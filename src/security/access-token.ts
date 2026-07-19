import { createHmac, timingSafeEqual } from "node:crypto";
import type { TenantRole } from "@prisma/client";

export type AccessTokenPayload = {
  sub: string;
  membershipId: string;
  tenantId: string;
  role: TenantRole;
  iat: number;
  exp: number;
};

export const DEVELOPMENT_AUTH_TOKEN_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_SECRET =
  "89abcdef0123456789abcdef0123456789abcdef0123456789abcdef01234567";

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
    return Buffer.from(TEST_SECRET, "hex");
  }
  if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) {
    throw new Error(
      "AUTH_TOKEN_SECRET must contain exactly 64 hexadecimal characters",
    );
  }
  if (new Set(secret.toLowerCase()).size === 1) {
    throw new Error("AUTH_TOKEN_SECRET must not repeat one character");
  }
  if (
    environment.NODE_ENV === "production" &&
    secret.toLowerCase() === DEVELOPMENT_AUTH_TOKEN_SECRET
  ) {
    throw new Error(
      "AUTH_TOKEN_SECRET development example cannot be used in production",
    );
  }
  if (
    environment.NODE_ENV === "production" &&
    usesRepeatedPattern(secret.toLowerCase())
  ) {
    throw new Error("AUTH_TOKEN_SECRET must not use a repeated pattern");
  }
  return Buffer.from(secret, "hex");
}

function tokenLifetime(environment: NodeJS.ProcessEnv = process.env): number {
  const lifetime = Number(environment.AUTH_TOKEN_TTL_SECONDS ?? 3600);
  if (!Number.isInteger(lifetime) || lifetime < 60) {
    throw new Error("AUTH_TOKEN_TTL_SECONDS must be an integer of at least 60");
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

export function createAccessToken({
  userId,
  membershipId,
  tenantId,
  role,
}: {
  userId: string;
  membershipId: string;
  tenantId: string;
  role: TenantRole;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const lifetime = tokenLifetime();
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const payload = encodeJson({
    sub: userId,
    membershipId,
    tenantId,
    role,
    iat: now,
    exp: now + lifetime,
  });
  const unsignedToken = `${header}.${payload}`;
  return `${unsignedToken}.${signature(unsignedToken)}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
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
    ) as Partial<AccessTokenPayload>;
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    if (!payload.sub || !payload.membershipId || !payload.tenantId) return null;
    if (
      typeof payload.exp !== "number" ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now
    )
      return null;
    return payload as AccessTokenPayload;
  } catch {
    return null;
  }
}
