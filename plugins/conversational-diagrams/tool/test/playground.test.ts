import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { parse } from "yaml";
import { render } from "../src/core/index.ts";
import { BODY_TYPES, EDGE_KEYS, NODE_KEYS, TOP_KEYS } from "../src/core/spec.ts";
import { parseEr } from "../src/core/body/er.ts";
import { parseClass } from "../src/core/body/class.ts";
import { parseState } from "../src/core/body/state.ts";
import { parseSequence } from "../src/core/body/sequence.ts";
import { parseGantt } from "../src/core/body/gantt.ts";
import { CATALOG, EXAMPLES } from "../playground/catalog.ts";
import { BODY_LINES, FIELDS, fieldAt } from "../playground/fields.ts";
import { SpecMap, refOf } from "../playground/locate.ts";

const dir = new URL("../examples/", import.meta.url);
const read = (id: string) => readFileSync(new URL(id + ".yaml", dir), "utf8");

test("the catalog covers every type and every example file", () => {
  assert.deepEqual(CATALOG.map((t) => t.id).sort(), ["grid", "schema", ...BODY_TYPES].sort());
  const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".yaml")).map((f) => f.replace(/\.yaml$/, ""));
  assert.deepEqual(EXAMPLES.map((e) => e.id).sort(), files.sort());
});

test("every example renders as its type, with no lint findings", async () => {
  for (const e of EXAMPLES) {
    const r = await render(read(e.id));
    assert.equal(r.spec.type, e.type.id, e.id);
    assert.deepEqual(r.warnings, [], e.id);
  }
});

test("the field reference lists exactly the keys the parser accepts", () => {
  const keys = (scope: string) => FIELDS.filter((f) => f.scope === scope).map((f) => f.key).sort();
  assert.deepEqual(keys("spec"), [...TOP_KEYS].sort());
  assert.deepEqual(keys("node"), [...NODE_KEYS].sort());
  assert.deepEqual(keys("edge"), [...EDGE_KEYS].sort());
});

test("each field's example has the right type and uses the field", () => {
  for (const f of FIELDS)
    for (const [t, id] of Object.entries(f.see)) {
      assert.ok(existsSync(new URL(id + ".yaml", dir)), `${f.key}: ${id}`);
      const js = parse(read(id));
      if (t !== "*") assert.equal(js.type ?? "grid", t, `${f.key}: ${id}`);
      const inside = { spec: [js], axis: [js.rows, js.cols], node: Object.values(js.nodes ?? {}), edge: js.edges ?? [], status: Object.values(js.statuses ?? {}) }[f.scope] as any[];
      assert.ok(inside.some((x) => x && typeof x === "object" && f.key in x), `${f.scope}.${f.key} is not in ${id}`);
    }
});

test("every type with a body lists its lines, and every sample parses", () => {
  assert.deepEqual(Object.keys(BODY_LINES).sort(), [...BODY_TYPES].sort());
  const parse = { er: parseEr, class: parseClass, state: parseState, sequence: parseSequence, gantt: (s: string) => parseGantt(`${s}\nLast :zz, 2026-06-01, 1d`) };
  for (const t of BODY_TYPES) for (const { write } of BODY_LINES[t]!) assert.doesNotThrow(() => parse[t](write), `${t}: ${write}`);
});

test("every drawn box and connector maps back to a line that names it", async () => {
  for (const e of EXAMPLES) {
    const text = read(e.id);
    const map = new SpecMap(text);
    const { svg } = await render(text);
    const un = (s?: string) => s?.replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
    let n = 0;
    for (const tag of svg.match(/<[a-z]+ [^>]*data-(?:node|edge)="[^>]*>/g) ?? []) {
      const at = (k: string) => un(tag.match(new RegExp(`data-${k}="([^"]*)"`))?.[1]);
      const ref = refOf({ node: at("node"), edge: at("edge"), line: at("line") });
      if (!ref) continue;
      n++;
      const r = map.element(ref);
      assert.ok(r, `${e.id}: ${JSON.stringify(ref)}`);
      const line = text.split("\n")[map.lineOf(r.from) - 1];
      const name = at("node") ?? at("edge")!.replace(/#\d+$/, "").split(">")[1];
      assert.ok(line.includes(name) || (/^(start|end)$/.test(name) && line.includes("[*]")), `${e.id}: ${name} -> ${line}`);
    }
    assert.ok(n > 0, `${e.id}: nothing to link`);
  }
});

test("problems point at their line", () => {
  const line = (text: string, msg: string) => {
    const m = new SpecMap(text);
    const r = m.problem(msg);
    return r && text.split("\n")[m.lineOf(r.from) - 1].trim();
  };
  const grid = "title: t\ncols: [A]\nnodes:\n  x: {col: B, titel: hi}\n  y: {col: A}\nedges:\n  - 'x -> y'\n  - 'y -> z'\n";
  assert.equal(line(grid, "nodes.x.titel: unknown key"), "x: {col: B, titel: hi}");
  assert.equal(line(grid, "edge y -> z: unknown node 'z'"), "- 'y -> z'");
  assert.equal(line(grid, "edges[0]: bad"), "- 'x -> y'");
  const seq = "type: sequence\ntitle: x\nbody: |\n  A->>B: hi\n  B-->>\n";
  assert.equal(line(seq, "body line 2: 'B-->>': expected a message"), "B-->>");
  const schema = "type: schema\ntitle: x\nplace:\n  b.c: rigt-of a\ntables:\n  b.c: [id uuid XX]\n";
  assert.equal(line(schema, "tables.b.c[0]: 'XX' is not a chip"), "b.c: [id uuid XX]");
  assert.equal(line(schema, "place.b.c: 'rigt-of a': expected"), "b.c: rigt-of a");
});

test("the cursor finds its field", () => {
  const text = read("deps");
  const at = (needle: string) => fieldAt(new SpecMap(text).pathAt(text.indexOf(needle) + 1), "grid");
  assert.equal(at("focus: critical")?.key, "focus");
  assert.deepEqual([at("status: done")?.scope, at("status: done")?.key], ["node", "status"]);
  assert.deepEqual([at("axis: EPIC")?.scope, at("axis: EPIC")?.key], ["axis", "axis"]);
});
