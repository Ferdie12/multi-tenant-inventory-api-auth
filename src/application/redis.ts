import { createClient } from "redis";
import type { RedisReply, SendCommandFn } from "rate-limit-redis";
import { RedisStore } from "rate-limit-redis";

import { HttpError } from "../error/response-error";
import { redisUrl } from "./runtime-config";

export const redisClient = createClient({
  url: redisUrl(),
  disableOfflineQueue: true,
  socket: {
    connectTimeout: 1_000,
    reconnectStrategy: false,
  },
});

redisClient.on("error", () => {
  console.error("[redis] connection error");
});

let connectionPromise: Promise<void> | undefined;

export function connectRedis(): Promise<void> {
  if (redisClient.isReady) return Promise.resolve();
  if (!connectionPromise) {
    const attempt = (
      redisClient.isOpen ? Promise.resolve() : redisClient.connect()
    ).then(() => undefined);
    connectionPromise = attempt;
    void attempt.then(
      () => {
        if (connectionPromise === attempt) connectionPromise = undefined;
      },
      () => {
        if (connectionPromise === attempt) connectionPromise = undefined;
      },
    );
  }
  return connectionPromise;
}

export async function closeRedis(): Promise<void> {
  connectionPromise = undefined;
  if (redisClient.isOpen) await redisClient.close();
}

export async function pingRedis(): Promise<string> {
  return withRedisOperation(() => redisClient.ping());
}

export function rateLimitKeyPrefix(scope: string): string {
  const environment = process.env.NODE_ENV ?? "development";
  const namespace =
    environment === "test" ? `test:${process.pid}` : environment;
  return `inventory:${namespace}:${scope}:`;
}

let activeRedisOperations = 0;

async function withRedisOperation<T>(operation: () => Promise<T>): Promise<T> {
  activeRedisOperations += 1;
  try {
    await connectRedis();
    redisClient.ref();
    return await operation();
  } finally {
    activeRedisOperations -= 1;
    if (activeRedisOperations === 0 && redisClient.isOpen) redisClient.unref();
  }
}

const sendRedisCommand: SendCommandFn = (...args) =>
  withRedisOperation(
    async () => (await redisClient.sendCommand(args)) as RedisReply,
  );

export function createRedisRateLimitStore(
  scope: string,
  commandSender: SendCommandFn = sendRedisCommand,
): RedisStore {
  return new RedisStore({
    prefix: rateLimitKeyPrefix(scope),
    sendCommand: async (...args: string[]) => {
      try {
        return await commandSender(...args);
      } catch {
        throw new HttpError(
          503,
          "Rate limiting service unavailable",
          undefined,
          "RATE_LIMIT_UNAVAILABLE",
        );
      }
    },
  });
}
