import test from "node:test";
import assert from "node:assert/strict";

import {
  shutdownApplication,
  startApplication,
  type HttpServerLike,
} from "../src/application/lifecycle";
import { startupFailureMessage } from "../src/application/startup-error";
import { RuntimeConfigurationError } from "../src/error/runtime-configuration-error";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function immediateServer(events: string[] = []): HttpServerLike {
  return {
    close(callback) {
      events.push("close-server");
      callback();
      return this;
    },
    closeAllConnections() {
      events.push("force-close");
    },
  };
}

test("startup reports safe configuration errors without leaking dependency details", () => {
  assert.equal(
    startupFailureMessage(
      new RuntimeConfigurationError(
        "AUTH_TOKEN_SECRET must contain exactly 64 hexadecimal characters",
      ),
    ),
    "[startup] configuration error: AUTH_TOKEN_SECRET must contain exactly 64 hexadecimal characters",
  );
  assert.equal(
    startupFailureMessage(
      new Error("postgresql://user:password@database.internal/inventory"),
    ),
    "[startup] runtime dependencies unavailable",
  );
});

test("startup listens only after PostgreSQL and Redis connect", async () => {
  const postgres = deferred();
  const redis = deferred();
  const server = immediateServer();
  let listenCalls = 0;
  const startup = startApplication({
    connectPostgres: () => postgres.promise,
    connectRedis: () => redis.promise,
    closePostgres: async () => undefined,
    closeRedis: async () => undefined,
    listen: () => {
      listenCalls += 1;
      return server;
    },
    startupTimeoutMs: 100,
  });

  await Promise.resolve();
  assert.equal(listenCalls, 0);
  postgres.resolve();
  await Promise.resolve();
  assert.equal(listenCalls, 0);
  redis.resolve();

  assert.equal(await startup, server);
  assert.equal(listenCalls, 1);
});

test("startup failure and deadline prevent the server from listening", async () => {
  let rejectionListenCalls = 0;
  await assert.rejects(
    startApplication({
      connectPostgres: async () => {
        throw new Error("database unavailable");
      },
      connectRedis: async () => undefined,
      closePostgres: async () => undefined,
      closeRedis: async () => undefined,
      listen: () => {
        rejectionListenCalls += 1;
        return immediateServer();
      },
      startupTimeoutMs: 100,
    }),
    /database unavailable/,
  );
  assert.equal(rejectionListenCalls, 0);

  let timeoutListenCalls = 0;
  await assert.rejects(
    startApplication({
      connectPostgres: () => new Promise<void>(() => undefined),
      connectRedis: async () => undefined,
      closePostgres: async () => undefined,
      closeRedis: async () => undefined,
      listen: () => {
        timeoutListenCalls += 1;
        return immediateServer();
      },
      startupTimeoutMs: 10,
    }),
    /startup timed out/,
  );
  assert.equal(timeoutListenCalls, 0);
});

test("shutdown marks readiness unavailable before draining requests", async () => {
  const events: string[] = [];
  await shutdownApplication({
    server: immediateServer(events),
    markShuttingDown: () => events.push("not-ready"),
    closePostgres: async () => {
      events.push("close-postgres");
    },
    closeRedis: async () => {
      events.push("close-redis");
    },
    drainTimeoutMs: 100,
  });

  assert.deepEqual(events, [
    "not-ready",
    "close-server",
    "close-postgres",
    "close-redis",
  ]);
});

test("shutdown waits for active requests before closing dependencies", async () => {
  const drain = deferred();
  const events: string[] = [];
  const server: HttpServerLike = {
    close(callback) {
      events.push("close-server");
      void drain.promise.then(() => callback());
      return this;
    },
    closeAllConnections() {
      events.push("force-close");
    },
  };
  const shutdown = shutdownApplication({
    server,
    markShuttingDown: () => events.push("not-ready"),
    closePostgres: async () => {
      events.push("close-postgres");
    },
    closeRedis: async () => {
      events.push("close-redis");
    },
    drainTimeoutMs: 100,
  });

  await Promise.resolve();
  assert.deepEqual(events, ["not-ready", "close-server"]);
  drain.resolve();
  await shutdown;

  assert.deepEqual(events, [
    "not-ready",
    "close-server",
    "close-postgres",
    "close-redis",
  ]);
});

test("shutdown force-closes after the deadline and remains idempotent", async () => {
  const events: string[] = [];
  const server: HttpServerLike = {
    close() {
      events.push("close-server");
      return this;
    },
    closeAllConnections() {
      events.push("force-close");
    },
  };
  const options = {
    server,
    markShuttingDown: () => events.push("not-ready"),
    closePostgres: async () => {
      events.push("close-postgres");
    },
    closeRedis: async () => {
      events.push("close-redis");
    },
    drainTimeoutMs: 10,
  };

  await Promise.all([
    shutdownApplication(options),
    shutdownApplication(options),
  ]);

  assert.equal(events.filter((event) => event === "not-ready").length, 1);
  assert.equal(events.filter((event) => event === "close-server").length, 1);
  assert.equal(events.filter((event) => event === "force-close").length, 1);
  assert.equal(events.filter((event) => event === "close-postgres").length, 1);
  assert.equal(events.filter((event) => event === "close-redis").length, 1);
});
