import { connectRedis, redisClient } from "../../src/application/redis";

export async function clearTestRateLimitKeys(): Promise<void> {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Refusing to clear Redis keys outside NODE_ENV=test");
  }

  await connectRedis();
  redisClient.ref();
  try {
    const keys: string[] = [];
    for await (const batch of redisClient.scanIterator({
      MATCH: `inventory:test:${process.pid}:*`,
      COUNT: 100,
    })) {
      keys.push(...batch);
    }
    await Promise.all(keys.map((key) => redisClient.unlink(key)));
  } finally {
    redisClient.unref();
  }
}
