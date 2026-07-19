import { RuntimeConfigurationError } from "../error/runtime-configuration-error";

export function redisUrl(environment: NodeJS.ProcessEnv = process.env): string {
  const value = environment.REDIS_URL;
  if (!value) throw new RuntimeConfigurationError("REDIS_URL is required");

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new RuntimeConfigurationError(
      "REDIS_URL must be a valid redis:// or rediss:// URL",
    );
  }

  if (
    !url.hostname ||
    (url.protocol !== "redis:" && url.protocol !== "rediss:")
  ) {
    throw new RuntimeConfigurationError(
      "REDIS_URL must be a valid redis:// or rediss:// URL",
    );
  }
  return value;
}

export function trustProxyHops(
  environment: NodeJS.ProcessEnv = process.env,
): number {
  const value = environment.TRUST_PROXY ?? "0";
  const hops = Number(value);
  if (!Number.isInteger(hops) || hops < 0) {
    throw new RuntimeConfigurationError(
      "TRUST_PROXY must be a non-negative integer",
    );
  }
  return hops;
}
