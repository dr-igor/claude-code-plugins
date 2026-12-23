import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const workspace = mkdtempSync(join(tmpdir(), "conversational-diagrams-test-"));
after(() => rmSync(workspace, { recursive: true, force: true }));

function runWithoutWritableHome(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [fromHere("../src/cli/main.ts"), ...args], {
    encoding: "utf8",
    env: { ...process.env, HOME: "/dev/null", XDG_CACHE_HOME: "/dev/null", TMPDIR: workspace },
  });
  return { status, stdout, stderr };
}

test("cli: render needs only the spec's folder and the temp directory to be writable", () => {
  const spec = join(workspace, "deps.yaml");
  copyFileSync(fromHere("../examples/deps.yaml"), spec);
  const run = runWithoutWritableHome("render", spec);
  assert.deepEqual({ status: run.status, stderr: run.stderr }, { status: 0, stderr: "" });
  assert.match(readFileSync(join(workspace, "deps.svg"), "utf8"), /^<svg /);
});

test("cli: an invalid spec exits 1, names the field and writes no SVG", () => {
  const spec = join(workspace, "broken.yaml");
  writeFileSync(spec, 'title: "A finding"\ncols: [A]\nrows: auto\nnodes:\n  x: {col: A, titel: X}\n');
  const run = runWithoutWritableHome("render", spec);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /nodes\.x\.titel: unknown key/);
  assert.equal(existsSync(join(workspace, "broken.svg")), false);
});
