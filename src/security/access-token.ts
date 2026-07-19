import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { TenantRole } from "@prisma/client";

import { RuntimeConfigurationError } from "../error/runtime-configuration-error";

export type AccessTokenPayload = {
  sub: string;
  membershipId: string;
  tenantId: string;
  role: TenantRole;
  sessionGeneration: number;
  iat: number;
  exp: number;
};

type VerifiedAccessTokenPayload = Omit<
  AccessTokenPayload,
  "sessionGeneration"
> & {
  sessionGeneration?: number;
};

let processTestSecret: Buffer | undefined;

function usesRepeatedPattern(secret: string): boolean {
  for (const patternLength of [2, 4, 8, 16, 32]) {
    const pattern = secret.slice(0, patternLength);
    if (pattern.repeat(64 / patternLength) === secret) return true;
  }
  return false;
}

export function authTokenSecret(
  environment: NodeJS.ProcessEnv = process.env,
): Buffer {
  const secret = environment.AUTH_TOKEN_SECRET;
  if (environment.NODE_ENV === "test") {
    processTestSecret ??= randomBytes(32);
    return Buffer.from(processTestSecret);
  }
  if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) {
    throw new RuntimeConfigurationError(
      "AUTH_TOKEN_SECRET must contain exactly 64 hexadecimal characters",
    );
  }
  if (new Set(secret.toLowerCase()).size === 1) {
    throw new RuntimeConfigurationError(
      "AUTH_TOKEN_SECRET must not repeat one character",
    );
  }
  if (
    environment.NODE_ENV === "production" &&
    usesRepeatedPattern(secret.toLowerCase())
  ) {
    throw new RuntimeConfigurationError(
      "AUTH_TOKEN_SECRET must not use a repeated pattern",
    );
  }
  return Buffer.from(secret, "hex");
}

function tokenLifetime(environment: NodeJS.ProcessEnv = process.env): number {
  const lifetime = Number(environment.AUTH_TOKEN_TTL_SECONDS ?? 3600);
  if (!Number.isInteger(lifetime) || lifetime < 60) {
    throw new RuntimeConfigurationError(
      "AUTH_TOKEN_TTL_SECONDS must be an integer of at least 60",
    );
  }
  return lifetime;
}

export function assertAuthConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
) {
  authTokenSecret(environment);
  tokenLifetime(environment);
}

function encodeJson(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signature(value: string): string {
  return createHmac("sha256", authTokenSecret())
    .update(value)
    .digest("base64url");
}

function hasValidSessionGeneration(
  payload: Partial<VerifiedAccessTokenPayload>,
): boolean {
  if (payload.sessionGeneration === undefined) return true;
  return (
    typeof payload.sessionGeneration === "number" &&
    Number.isInteger(payload.sessionGeneration) &&
    payload.sessionGeneration >= 1
  );
}

export function createAccessToken({
  userId,
  membershipId,
  tenantId,
  role,
  sessionGeneration,
}: {
  userId: string;
  membershipId: string;
  tenantId: string;
  role: TenantRole;
  sessionGeneration: number;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const lifetime = tokenLifetime();
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const payload = encodeJson({
    sub: userId,
    membershipId,
    tenantId,
    role,
    sessionGeneration,
    iat: now,
    exp: now + lifetime,
  });
  const unsignedToken = `${header}.${payload}`;
  return `${unsignedToken}.${signature(unsignedToken)}`;
}

export function verifyAccessToken(
  token: string,
): VerifiedAccessTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const unsignedToken = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(signature(unsignedToken));
  const actual = Buffer.from(parts[2]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    const header = JSON.parse(
      Buffer.from(parts[0], "base64url").toString(),
    ) as {
      alg?: string;
      typ?: string;
    };
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString(),
    ) as Partial<VerifiedAccessTokenPayload>;
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    if (!payload.sub || !payload.membershipId || !payload.tenantId) return null;
    if (!hasValidSessionGeneration(payload)) return null;
    if (
      typeof payload.exp !== "number" ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now
    )
      return null;
    return payload as VerifiedAccessTokenPayload;
  } catch {
    return null;
  }
}
