import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSpec, render, SpecError } from "../src/core/index.ts";
import { parseEdgeString, criticalPath, type GridSpec } from "../src/core/spec.ts";
import { geometry, initialCells, barycenter } from "../src/core/grid/layout.ts";
import { route } from "../src/core/grid/route.ts";

const ex = (n: string) => readFileSync(new URL(`../examples/${n}.yaml`, import.meta.url), "utf8");
const GRIDS = ["deps", "delta", "swimlane"];

test("edge strings: fan-in, labels, status, kinds", () => {
  assert.deepEqual(parseEdgeString("a, b -> c : JWKS [added]"), { from: ["a", "b"], to: ["c"], kind: "solid", label: "JWKS", status: "added" });
  assert.equal(parseEdgeString("a ..> b")?.kind, "dashed");
  assert.equal(parseEdgeString("a => b")?.kind, "focus");
  assert.equal(parseEdgeString("a b"), null);
});

test("errors name the path and suggest the fix", () => {
  try {
    parseSpec("title: t\ncols: [A]\nnodes:\n  x: {col: B, titel: hi}\nedges: ['x -> y']\n");
    assert.fail("should throw");
  } catch (e) {
    assert.ok(e instanceof SpecError);
    const m = (e as SpecError).message;
    assert.match(m, /nodes\.x\.titel: unknown key \(did you mean 'title'\?\)/);
    assert.match(m, /nodes\.x\.col: 'B' is not in cols \(A\)/);
    assert.match(m, /unknown node 'y'/);
  }
});

test("auto ranks follow solid edges; dashed edges keep the source's rank", () => {
  const s = parseSpec(ex("deps")) as GridSpec;
  const r = Object.fromEntries(s.nodes.map((n) => [n.id, n.rank]));
  assert.equal(r.S1, 0);
  assert.equal(r.L5, r.L2);
  assert.equal(r.S3, 7);
});

test("critical path matches the Python prototype (9 pts through the ledger)", () => {
  const s = parseSpec(ex("deps")) as GridSpec;
  const cp = criticalPath(s);
  assert.equal(cp.total, 9);
  for (const id of ["L2", "L3", "L4", "A4", "S3"]) assert.ok(cp.nodes.has(id), id);
});

for (const name of GRIDS)
  test(`${name}: boxes don't overlap; routes are orthogonal and never cross a box`, () => {
    const s = parseSpec(ex(name)) as GridSpec;
    let cells = initialCells(s);
    const sizing = { gaps: Array(s.ranks.items.length + 1).fill(46), gutters: Array(s.lanes.items.length + 1).fill(38) };
    cells = barycenter(s, cells, geometry(s, cells, sizing));
    const g = geometry(s, cells, sizing);
    const boxes = [...g.boxes.values()];
    for (const a of boxes)
      for (const b of boxes)
        if (a !== b) assert.ok(a.u + a.su <= b.u || b.u + b.su <= a.u || a.v + a.sv <= b.v || b.v + b.sv <= a.v, `${a.id} overlaps ${b.id}`);
    for (const { edge, pts } of route(s, g).routes) {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [p, q] = [pts[i], pts[i + 1]];
        assert.ok(Math.abs(p.u - q.u) < 0.01 || Math.abs(p.v - q.v) < 0.01, `${edge.from}>${edge.to} has a diagonal`);
        for (const b of boxes) {
          if (b.id === edge.from || b.id === edge.to) continue;
          const [ul, uh] = [Math.min(p.u, q.u), Math.max(p.u, q.u)];
          const [vl, vh] = [Math.min(p.v, q.v), Math.max(p.v, q.v)];
          const crosses = uh > b.u + 1 && ul < b.u + b.su - 1 && vh > b.v + 1 && vl < b.v + b.sv - 1;
          assert.ok(!crosses, `${edge.from}>${edge.to} passes through ${b.id}`);
        }
      }
    }
  });

for (const name of [...GRIDS, "sequence", "er", "gantt", "class", "state"])
  test(`${name}: renders an SVG with the finding as its title`, async () => {
    const r = await render(ex(name));
    assert.match(r.svg, /^<svg /);
    const first = r.spec.title.split(" ").slice(0, 3).join(" ").replace(/&/g, "&amp;").replace(/'/g, "'");
    assert.ok(r.svg.includes(first), "title present");
  });

test("body errors come back together, each with its line, the text and what was expected", async () => {
  await assert.rejects(render("type: er\ntitle: t\nplace: {A: at 0 0}\nbody: |\n  A ||--o{ B : x\n  A ||--> B\n  direction LR\n"), (e: unknown) => {
    assert.ok(e instanceof SpecError);
    assert.equal(e.problems.length, 2);
    assert.match(e.problems[0], /^body line 2: 'A \|\|--> B': expected a relationship/);
    assert.match(e.problems[1], /^body line 3: 'direction LR': layout comes from the spec/);
    return true;
  });
});

test("grid: a labelled edge across a gutter gets room for its label; a label with no spot is a warning", async () => {
  const spec = (edge: string, cols: [string, string]) => `title: t
cols: [A, B]
rows: [x]
nodes:
  a: {col: ${cols[0]}, row: x, title: A}
  b: {col: ${cols[1]}, row: x, title: B}
edges: ["${edge}"]
`;
  assert.deepEqual((await render(spec("a -> b : nightly rsync cron", ["A", "B"]))).warnings, []);
  const inside = await render(spec("a -> b : nightly rsync cron", ["A", "A"]));
  assert.equal(inside.warnings.length, 1);
  assert.match(inside.warnings[0], /no clear spot for the label 'nightly rsync cron'/);
});

test("grid: two edges between the same pair are drawn on separate tracks", async () => {
  const { svg } = await render(`title: t
cols: [A]
rows: [x, y]
nodes:
  a: {col: A, row: x, title: A}
  b: {col: A, row: y, title: B}
edges: ["a -> b : old [removed]", "a -> b : new [added]"]
`);
  const ds = [...svg.matchAll(/<path d="([^"]+)"[^>]*data-edge="a&gt;b"|<path d="([^"]+)"[^>]*data-edge="a>b"/g)].map((m) => m[1] ?? m[2]);
  assert.equal(ds.length, 2);
  assert.notEqual(ds[0], ds[1]);
});

test("grid: risk takes true, and points a sentence at note", async () => {
  await assert.rejects(render(`title: t\ncols: [A]\nnodes:\n  a: {col: A, title: A, risk: "may lose data"}\n`), /nodes\.a\.risk: .*note/);
});

test("grid: notes are drawn after the nodes' own, and keys of other types are errors", async () => {
  const { svg } = await render(`title: t\ncols: [A]\nnodes:\n  a: {col: A, title: A, note: first}\nnotes: [second]\n`);
  assert.ok(svg.indexOf("first") > 0 && svg.indexOf("first") < svg.indexOf("second"));
  await assert.rejects(render(`title: t\ncols: [A]\nnodes:\n  a: {col: A, title: A}\nplace: {a: at 0 0}\n`), /place: not used by a grid/);
});
