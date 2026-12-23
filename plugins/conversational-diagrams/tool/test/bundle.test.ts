import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const BUNDLE = "conversational-diagrams.mjs";
const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

test("bundle: the skill's committed CLI matches the source (run `just bundle` if not)", async () => {
  const outDir = mkdtempSync(join(tmpdir(), "conversational-diagrams-bundle-"));
  try {
    await build({ root: fromHere(".."), configFile: fromHere("../vite.cli.config.ts"), logLevel: "silent", build: { outDir } });
    const committed = readFileSync(fromHere(`../../skills/conversational-diagrams/scripts/${BUNDLE}`), "utf8");
    assert.ok(readFileSync(join(outDir, BUNDLE), "utf8") === committed, "the committed bundle is stale");
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
