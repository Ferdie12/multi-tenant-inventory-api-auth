import { prisma } from "../application/database";
import { pingRedis } from "../application/redis";

export type HealthDependencies = {
  postgres: () => Promise<unknown>;
  redis: () => Promise<unknown>;
};

export type ReadinessResult = {
  ready: boolean;
  dependencies: {
    postgres: boolean;
    redis: boolean;
  };
};

const defaultDependencies: HealthDependencies = {
  postgres: async () => {
    await prisma.$queryRaw`SELECT 1`;
  },
  redis: pingRedis,
};

let shuttingDown = false;

export function setShuttingDown(value: boolean): void {
  shuttingDown = value;
}

export function withDeadline<T>(
  operation: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out`)),
      timeoutMs,
    );
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function checkReadiness(
  dependencies: HealthDependencies = defaultDependencies,
  timeoutMs = 1_000,
): Promise<ReadinessResult> {
  if (shuttingDown) {
    return {
      ready: false,
      dependencies: { postgres: false, redis: false },
    };
  }

  const [postgres, redis] = await Promise.allSettled([
    withDeadline(
      Promise.resolve().then(dependencies.postgres),
      timeoutMs,
      "PostgreSQL readiness probe",
    ),
    withDeadline(
      Promise.resolve().then(dependencies.redis),
      timeoutMs,
      "Redis readiness probe",
    ),
  ]);
  const dependencyStatus = {
    postgres: postgres.status === "fulfilled",
    redis: redis.status === "fulfilled",
  };

  return {
    ready: dependencyStatus.postgres && dependencyStatus.redis,
    dependencies: dependencyStatus,
  };
}
