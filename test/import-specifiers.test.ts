import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import type { Dirent } from "node:fs";

const sourceRoots = ["../src", "../test", "../scripts"];
const localJavaScriptImport =
  /(?:from\s+|import\s*\()\s*["']\.{1,2}\/[^"']+\.js["']/g;

async function collectTypeScriptFiles(directory: URL): Promise<URL[]> {
  const entries: Dirent[] = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const location = new URL(entry.name, `${directory.href}/`);
      if (entry.isDirectory()) return collectTypeScriptFiles(location);
      return entry.name.endsWith(".ts") ? [location] : [];
    }),
  );
  return files.flat();
}

test("local TypeScript imports do not use JavaScript extensions", async () => {
  const files = (
    await Promise.all(
      sourceRoots.map((root) => collectTypeScriptFiles(new URL(root, import.meta.url))),
    )
  ).flat();

  const violations: string[] = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    if (localJavaScriptImport.test(source)) violations.push(file.pathname);
    localJavaScriptImport.lastIndex = 0;
  }

  assert.deepEqual(violations, []);
});
