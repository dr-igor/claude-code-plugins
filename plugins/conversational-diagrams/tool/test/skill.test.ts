import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { render } from "../src/core/index.ts";
import { BODY_TYPES, NODE_KEYS, parseSpec } from "../src/core/spec.ts";
import { STATUSES } from "../src/core/theme.ts";

const md = readFileSync(new URL("../../skills/conversational-diagrams/SKILL.md", import.meta.url), "utf8");
const specs = [...md.matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1]);

test("skill: every example renders without warnings", async () => {
  for (const s of specs) {
    const r = await render(s);
    assert.deepEqual(r.warnings, [], r.spec.title);
  }
});

test("skill: one example per type", () => {
  assert.deepEqual(specs.map((s) => parseSpec(s).type).sort(), ["grid", "schema", ...BODY_TYPES].sort());
});

test("skill: lists every node field and status", () => {
  const nodeLine = md.match(/^- Node: `([^`]+)`/m)![1].split(" ");
  assert.deepEqual([...nodeLine].sort(), NODE_KEYS.filter((k) => k !== "row" && k !== "col").sort());
  const line = md.match(/^- Status: (.+)/m)![1];
  for (const s of Object.keys(STATUSES)) assert.match(line, new RegExp(`\\b${s}\\b`));
});

test("skill: description fits the upload limit", () => {
  assert.ok(md.match(/^description: (.+)$/m)![1].length <= 1024);
});
