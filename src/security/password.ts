import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const TARGET_OPTIONS: ScryptOptions = {
  N: 32_768,
  r: 8,
  p: 3,
  maxmem: 64 * 1024 * 1024,
};
const LEGACY_OPTIONS: ScryptOptions = {
  N: 16_384,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
};
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const DUMMY_SALT = Buffer.alloc(SALT_LENGTH, 0x42);

export type PasswordVerification = {
  matches: boolean;
  needsRehash: boolean;
};

function deriveKey(
  password: string | Buffer,
  salt: string | Buffer,
  options: ScryptOptions,
) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, options, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key as Buffer);
      }
    });
  });
}

function decodePart(value: string, expectedLength: number) {
  if (!BASE64URL.test(value)) return null;
  const decoded = Buffer.from(value, "base64url");
  return decoded.length === expectedLength ? decoded : null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const derivedKey = await deriveKey(password, salt, TARGET_OPTIONS);
  return [
    "scrypt",
    "v2",
    String(TARGET_OPTIONS.N),
    String(TARGET_OPTIONS.r),
    String(TARGET_OPTIONS.p),
    salt.toString("base64url"),
    derivedKey.toString("base64url"),
  ].join("$");
}

export async function verifyUnknownPassword(password: string): Promise<void> {
  await deriveKey(password, DUMMY_SALT, TARGET_OPTIONS);
}

export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<PasswordVerification> {
  const parts = encodedHash.split("$");
  let salt: Buffer | null = null;
  let expected: Buffer | null = null;
  let options: ScryptOptions;
  let needsRehash: boolean;

  if (parts.length === 3 && parts[0] === "scrypt") {
    salt = decodePart(parts[1], SALT_LENGTH);
    expected = decodePart(parts[2], KEY_LENGTH);
    options = LEGACY_OPTIONS;
    needsRehash = true;
  } else if (
    parts.length === 7 &&
    parts[0] === "scrypt" &&
    parts[1] === "v2" &&
    parts[2] === String(TARGET_OPTIONS.N) &&
    parts[3] === String(TARGET_OPTIONS.r) &&
    parts[4] === String(TARGET_OPTIONS.p)
  ) {
    salt = decodePart(parts[5], SALT_LENGTH);
    expected = decodePart(parts[6], KEY_LENGTH);
    options = TARGET_OPTIONS;
    needsRehash = false;
  } else {
    await verifyUnknownPassword(password);
    return { matches: false, needsRehash: false };
  }

  if (!salt || !expected) {
    await verifyUnknownPassword(password);
    return { matches: false, needsRehash: false };
  }

  const actual = await deriveKey(password, salt, options);
  const matches = timingSafeEqual(expected, actual);
  if (!matches && needsRehash) {
    await verifyUnknownPassword(password);
  }
  return { matches, needsRehash };
}
