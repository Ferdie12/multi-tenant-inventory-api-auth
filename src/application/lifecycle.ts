import { prisma } from "./database";
import { closeRedis, connectRedis } from "./redis";
import { setShuttingDown, withDeadline } from "../service/health";

export type HttpServerLike = {
  close(callback: (error?: Error) => void): unknown;
  closeAllConnections?: () => void;
};

export type StartApplicationOptions = {
  listen: () => HttpServerLike;
  connectPostgres?: () => Promise<unknown>;
  connectRedis?: () => Promise<unknown>;
  closePostgres?: () => Promise<unknown>;
  closeRedis?: () => Promise<unknown>;
  markReady?: () => void;
  startupTimeoutMs?: number;
};

export type ShutdownApplicationOptions = {
  server: HttpServerLike;
  closePostgres?: () => Promise<unknown>;
  closeRedis?: () => Promise<unknown>;
  markShuttingDown?: () => void;
  drainTimeoutMs?: number;
};

const shutdownOperations = new WeakMap<object, Promise<void>>();

async function closeDependencies(
  closePostgres: () => Promise<unknown>,
  closeRedisConnection: () => Promise<unknown>,
): Promise<void> {
  const results = await Promise.allSettled([
    closePostgres(),
    closeRedisConnection(),
  ]);
  const failures = results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );
  if (failures.length > 0) {
    throw new AggregateError(failures, "Failed to close runtime dependencies");
  }
}

export async function startApplication(
  options: StartApplicationOptions,
): Promise<HttpServerLike> {
  const connectPostgres = options.connectPostgres ?? (() => prisma.$connect());
  const connectRedisConnection = options.connectRedis ?? connectRedis;
  const closePostgres = options.closePostgres ?? (() => prisma.$disconnect());
  const closeRedisConnection = options.closeRedis ?? closeRedis;

  try {
    await withDeadline(
      Promise.all([connectPostgres(), connectRedisConnection()]),
      options.startupTimeoutMs ?? 5_000,
      "Application startup",
    );
    (options.markReady ?? (() => setShuttingDown(false)))();
    return options.listen();
  } catch (error) {
    await Promise.allSettled([closePostgres(), closeRedisConnection()]);
    throw error;
  }
}

function drainServer(server: HttpServerLike): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.close((error?: Error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function performShutdown(
  options: ShutdownApplicationOptions,
): Promise<void> {
  (options.markShuttingDown ?? (() => setShuttingDown(true)))();

  const drained = Symbol("drained");
  const timedOut = Symbol("timed-out");
  const drain = drainServer(options.server).then(() => drained);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<typeof timedOut>((resolve) => {
    timer = setTimeout(
      () => resolve(timedOut),
      options.drainTimeoutMs ?? 10_000,
    );
  });

  try {
    const result = await Promise.race([drain, timeout]);
    if (result === timedOut) options.server.closeAllConnections?.();
  } finally {
    if (timer) clearTimeout(timer);
    await closeDependencies(
      options.closePostgres ?? (() => prisma.$disconnect()),
      options.closeRedis ?? closeRedis,
    );
  }
}

export function shutdownApplication(
  options: ShutdownApplicationOptions,
): Promise<void> {
  const existing = shutdownOperations.get(options.server);
  if (existing) return existing;

  const operation = performShutdown(options);
  shutdownOperations.set(options.server, operation);
  return operation;
}
