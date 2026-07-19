import assert from "node:assert/strict";
import test from "node:test";

import { hashPassword, verifyPassword } from "../src/security/password";

test("new password hashes use the fixed versioned scrypt parameters", async () => {
  const encoded = await hashPassword("Password!");

  assert.match(
    encoded,
    /^scrypt\$v2\$32768\$8\$3\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/,
  );
  assert.deepEqual(await verifyPassword("Password!", encoded), {
    matches: true,
    needsRehash: false,
  });
  assert.deepEqual(await verifyPassword("Wrong-password!", encoded), {
    matches: false,
    needsRehash: false,
  });
});

test("unsupported or malformed scrypt parameters are rejected without database-controlled work", async () => {
  const encoded = await hashPassword("Password!");
  const parts = encoded.split("$");
  parts[2] = "16384";

  assert.deepEqual(await verifyPassword("Password!", parts.join("$")), {
    matches: false,
    needsRehash: false,
  });
  assert.deepEqual(
    await verifyPassword("Password!", "scrypt$v2$1$1$1$bad$bad"),
    {
      matches: false,
      needsRehash: false,
    },
  );
});
