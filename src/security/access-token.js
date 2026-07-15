import { createHmac, timingSafeEqual } from "node:crypto";

const TEST_SECRET = "test-only-auth-secret-that-is-at-least-thirty-two-bytes";

function tokenSecret() {
  const secret = process.env.AUTH_TOKEN_SECRET;
  if (secret?.length >= 32) return secret;
  if (process.env.NODE_ENV === "test") return TEST_SECRET;
  throw new Error("AUTH_TOKEN_SECRET must contain at least 32 characters");
}

function tokenLifetime() {
  const lifetime = Number(process.env.AUTH_TOKEN_TTL_SECONDS ?? 3600);
  if (!Number.isInteger(lifetime) || lifetime < 60) {
    throw new Error("AUTH_TOKEN_TTL_SECONDS must be an integer of at least 60");
  }
  return lifetime;
}

export function assertAuthConfiguration() {
  tokenSecret();
  tokenLifetime();
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signature(value) {
  return createHmac("sha256", tokenSecret()).update(value).digest("base64url");
}

export function createAccessToken({ userId, membershipId, tenantId, role }) {
  const now = Math.floor(Date.now() / 1000);
  const lifetime = tokenLifetime();
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const payload = encodeJson({
    sub: userId,
    membershipId,
    tenantId,
    role,
    iat: now,
    exp: now + lifetime
  });
  const unsignedToken = `${header}.${payload}`;
  return `${unsignedToken}.${signature(unsignedToken)}`;
}

export function verifyAccessToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const unsignedToken = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(signature(unsignedToken));
  const actual = Buffer.from(parts[2]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    const now = Math.floor(Date.now() / 1000);
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    if (!payload.sub || !payload.membershipId || !payload.tenantId) return null;
    if (!Number.isInteger(payload.exp) || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}
