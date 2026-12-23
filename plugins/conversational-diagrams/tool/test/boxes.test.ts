import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { measure, render, SpecError } from "../src/core/index.ts";
import { lintPlacement, resolve } from "../src/core/place.ts";
import { churn } from "../src/core/churn.ts";

const ex = (n: string) => readFileSync(new URL(`../examples/${n}.yaml`, import.meta.url), "utf8");

function boxes(svg: string) {
  const out = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const m of svg.matchAll(/<g data-node="([^"]+)"[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g))
    out.set(m[1], { x: +m[2], y: +m[3], w: +m[4], h: +m[5] });
  return out;
}
function edges(svg: string) {
  return [...svg.matchAll(/<path d="([^"]+)"[^>]*data-edge="([^"]+)"/g)].map((m) => {
    const pts = [...m[1].matchAll(/[ML]\s*([\d.]+)[ ,]([\d.]+)/g)].map((p) => ({ x: +p[1], y: +p[2] }));
    const [from, to] = m[2].replace("&gt;", ">").split(">");
    return { from, to, pts, d: m[1] };
  });
}

for (const n of ["er", "class", "state", "schema"])
  test(`${n}: no lint warnings; no box overlaps another`, async () => {
    const r = await render(ex(n));
    assert.deepEqual(r.warnings, []);
    const bs = [...boxes(r.svg).values()];
    assert.ok(bs.length >= 4);
    for (let i = 0; i < bs.length; i++)
      for (let j = i + 1; j < bs.length; j++) {
        const [a, b] = [bs[i], bs[j]];
        assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, "boxes overlap");
      }
  });

test("schema: every FK leaves its column's row and enters the referenced column's row", async () => {
  const r = await render(ex("schema"));
  const B = boxes(r.svg);
  const rowY = (table: string, col: string) => {
    const g = r.svg.slice(r.svg.indexOf(`<g data-node="${table}">`));
    const m = g.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${col}</text>`));
    return +m![1] - 4;
  };
  const es = edges(r.svg);
  assert.equal(es.length, 4);
  const fk = [
    ["orders", "customer_id", "customers", "id"],
    ["order_items", "order_id", "orders", "id"],
    ["order_items", "product_id", "products", "id"],
    ["billing.invoices", "order_id", "orders", "id"],
  ];
  for (const [ft, fc, tt, tc] of fk) {
    const e = es.find((x) => x.from === ft && x.to === tt && Math.abs(x.pts[0].y - rowY(ft, fc)) < 9)!;
    assert.ok(e, `${ft}.${fc}`);
    const end = e.pts[e.pts.length - 1];
    assert.ok(Math.abs(end.y - rowY(tt, tc)) <= 8.5, `${ft}.${fc} -> ${tt}.${tc} lands on its row (±8 fan)`);
    const tb = B.get(tt)!;
    assert.ok(Math.abs(end.x - tb.x) < 1 || Math.abs(end.x - (tb.x + tb.w)) < 1, "ends on a side");
  }
});

test("schema: a CASCADE edge is the accent; its child table's header is tinted", async () => {
  const r = await render(ex("schema"));
  assert.match(r.svg, /stroke="#ff8a3d"[^>]*data-edge="order_items(&gt;|>)orders"/);
  assert.equal((r.svg.match(/stroke="#ff8a3d"[^>]*data-edge/g) ?? []).length, 1);
});

test("placement errors name the box", async () => {
  const er = (place: string, body: string) => render(`type: er\ntitle: t\nplace: {${place}}\nbody: |\n${body}`);
  const AB = "  A {\n    uuid id PK\n  }\n  B {\n    uuid id PK\n  }\n";
  await assert.rejects(er("A: at 0 0", AB), (e: unknown) => e instanceof SpecError && /'B' is defined but not placed/.test(e.message));
  await assert.rejects(er("A: at 0 0, B: below A 6, C: below A 6", AB), (e: unknown) => e instanceof SpecError && /'C' is placed but not defined/.test(e.message));
  await assert.rejects(er("A: below B 6, B: below A 6", AB), (e: unknown) => e instanceof SpecError && /cycle/.test(e.message));
  await assert.rejects(er("A: at 0 0, B: beside A", AB), (e: unknown) => e instanceof SpecError && /place\.B/.test(e.message));
  await assert.rejects(er("A: at 0 0, B: 'below A 6, middle'", AB), (e: unknown) => e instanceof SpecError && /left\|right\|center/.test(e.message));
  await assert.rejects(er("A: at 0 0, B: below A 6, top", AB), (e: unknown) => e instanceof SpecError && /quote the clause/.test(e.message));
});

test("placement: boxes align by edges, gaps are in 8 px units, a second clause overrides one axis", () => {
  const sizes = new Map([
    ["P", { w: 280, h: 96 }],
    ["Q", { w: 140, h: 80 }],
    ["R", { w: 170, h: 80 }],
    ["S", { w: 100, h: 40 }],
  ]);
  const r = resolve({ P: "at 0 0", Q: "below P 8", R: "right-of Q 4, top", S: "below Q 2, right; right-of R 3" }, sizes, 6);
  assert.deepEqual(r.errs, []);
  const [P, Q, R, S] = ["P", "Q", "R", "S"].map((k) => r.boxes.get(k)!);
  assert.equal(Q.x, P.x, "left edges line up");
  assert.equal(Q.y, P.y + P.h + 8);
  assert.equal(R.y, Q.y, "top edges line up");
  assert.equal(R.x, Q.x + Q.w + 4);
  assert.equal(S.y, Q.y + Q.h + 2, "first clause sets y");
  assert.equal(S.x, R.x + R.w + 3, "second clause overrides x only");
  assert.equal(Q.w, 18, "140 px rounds up to 18 units");
});

test("placement lint: overlaps come with a pasteable fix", () => {
  const sizes = new Map([
    ["A", { w: 160, h: 80 }],
    ["B", { w: 160, h: 80 }],
  ]);
  const r = resolve({ A: "at 0 0", B: "at 10 2" }, sizes, 6);
  const w = lintPlacement(r.boxes, 3, ["A", "B"]);
  assert.equal(w.length, 1);
  assert.match(w[0], /'B' overlaps 'A'.*'B: (right-of|below) A \d+, (top|left)'/);
});

test("class: the example lines Card up under PaymentMethod's left edge, BankTransfer beside it", async () => {
  const r = await render(ex("class"));
  const B = boxes(r.svg);
  assert.equal(B.get("Card")!.x, B.get("PaymentMethod")!.x);
  assert.equal(B.get("BankTransfer")!.y, B.get("Card")!.y);
  assert.ok(B.get("BankTransfer")!.x + B.get("BankTransfer")!.w <= B.get("PaymentMethod")!.x + B.get("PaymentMethod")!.w + 160, "compact: no column-width padding");
  for (const e of edges(r.svg).filter((x) => x.to === "Card" || x.to === "BankTransfer")) assert.equal(e.d.match(/Q/g)?.length ?? 0, 0, `${e.from} -> ${e.to} has no bend`);
});

test("routes never pass through a box", async () => {
  for (const n of ["er", "class", "state", "schema"]) {
    const r = await render(ex(n));
    const B = [...boxes(r.svg).values()];
    for (const e of edges(r.svg))
      for (let k = 0; k + 1 < e.pts.length; k++) {
        const [a, b] = [e.pts[k], e.pts[k + 1]];
        for (const bx of B) {
          const inside = (p: { x: number; y: number }) => p.x > bx.x + 1 && p.x < bx.x + bx.w - 1 && p.y > bx.y + 1 && p.y < bx.y + bx.h - 1;
          assert.ok(!inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), `${n}: ${e.from} -> ${e.to} crosses a box`);
        }
      }
  }
});

test("lint: a label with no room names the gap to widen, as a clause when it can", async () => {
  const r = await render(`type: er\ntitle: t\nplace: {A: at 0 0, B: right-of A 6}\nbody: |\n  A ||--o{ B : "has many published articles"\n  A {\n    uuid id PK\n  }\n  B {\n    uuid id PK\n  }\n`);
  assert.ok(r.warnings.some((w) => /no clear spot for label 'has many published articles'.*'B: right-of A \d+'/.test(w)), r.warnings.join("\n"));
});

test("schema spec: FK columns must exist; unquoted FK lines and numeric(12,2) in flow lists parse", async () => {
  await assert.rejects(
    render(`type: schema\ntitle: t\nplace: {a: at 0 0, b: right-of a 12}\ntables:\n  a: [id uuid PK]\n  b: [id uuid PK, a_id uuid FK]\nfks:\n  - b.nope -> a.id : ON DELETE CASCADE\n`),
    (e: unknown) => e instanceof SpecError && /table 'b' has no column 'nope'/.test(e.message),
  );
  const r = await render(`type: schema\ntitle: t\nplace: {a: at 0 0, b: right-of a 12}\ntables:\n  a: [id uuid PK, total numeric(12,2) NN]\n  b: [id uuid PK, a_id uuid FK]\nfks:\n  - b.a_id -> a.id : ON DELETE CASCADE\n`);
  assert.match(r.svg, />numeric\(12,2\)</);
  await assert.rejects(render(`type: schema\ntitle: t\ntables:\n  a: [id uuid PK]\n`), (e: unknown) => e instanceof SpecError && /place: required/.test(e.message));
});

test("lint: crossings are structural (restructure, not a gap); over-budget diagrams are reported", async () => {
  const body = "  A ||--o{ D : x\n  B ||--o{ C : y\n";
  const r = await render(`type: er\ntitle: t\nplace: {A: at 0 0, B: right-of A 10, C: below A 10, D: below B 10}\nexits: {"A>D": bottom top, "B>C": bottom top}\nbody: |\n${body}`);
  assert.ok(r.warnings.some((w) => w.startsWith("[restructure]") && /crosses|bends/.test(w)), r.warnings.join("\n"));
  assert.ok(!r.warnings.some((w) => w.startsWith("[restructure]") && /e\.g\. '/.test(w)), "structural lint never offers a gap clause");
  const many = Array.from({ length: 8 }, (_, i) => `C${i}`);
  const place = many.map((c, i) => (i ? `${c}: right-of C${i - 1} 4` : `${c}: at 0 0`)).join(", ");
  const r2 = await render(`type: class\ntitle: t\nplace: {${place}}\nbody: |\n${many.map((c) => `  class ${c}`).join("\n")}\n`);
  assert.ok(r2.warnings.some((w) => /8 boxes, budget 7/.test(w)), r2.warnings.join("\n"));
});

test("churn: a structural warning that survives a spacing-only change is called out", () => {
  const w = ["[restructure] A → D crosses B → C; ..."];
  const t1 = "type: er\nplace: {A: at 0 0, B: right-of A 10}\n";
  const t2 = "type: er\nplace: {A: at 0 0, B: right-of A 14}\n";
  const t3 = "type: er\nplace: {A: at 0 0, B: below A 10}\n";
  const a = churn(undefined, t1, w);
  assert.deepEqual(a.warnings, []);
  assert.match(churn(a.next, t2, w).warnings.join(), /survived a spacing-only change/);
  assert.deepEqual(churn(a.next, t3, w).warnings, [], "a real rearrangement is not churn");
  const b = churn(churn(a.next, t3, w).next, t1, w);
  assert.match(b.warnings.join(), /3 runs in a row/);
});

test("measure: sizes in units, and resolved corners when placed", async () => {
  const m = await measure(ex("class"));
  assert.match(m, /^unit 8 px/);
  assert.match(m, /PaymentMethod\s+\d+×\d+\s+at \d+ \d+/);
  assert.match(m, /edges: .*PaymentMethod>Card/);
});
