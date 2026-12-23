import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { measure, render, SpecError } from "../src/core/index.ts";
import { parseEr } from "../src/core/body/er.ts";
import { parseClass } from "../src/core/body/class.ts";
import { parseState } from "../src/core/body/state.ts";
import { parseSequence, type Block, type Message } from "../src/core/body/sequence.ts";
import { DAY, parseGantt } from "../src/core/body/gantt.ts";

const ex = (n: string) => readFileSync(new URL(`../examples/${n}.yaml`, import.meta.url), "utf8");
const fails = (f: () => unknown, re: RegExp) => assert.throws(f, (e: unknown) => e instanceof SpecError && re.test(e.message));
const spec = (type: string, body: string, more = "") => `type: ${type}\ntitle: t\n${more}body: |\n${body.replace(/^/gm, "  ")}\n`;
const day = (s: string) => Date.parse(s + "T00:00Z");

test("er: every cardinality at both ends, aliases, keys, types with commas and hyphenated names", () => {
  const m = parseEr(`CUSTOMER["Paying customer"] {\n varchar(255) name PK, FK "a comment"\n numeric(12,2) total\n}\nCUSTOMER }o..|{ LINE-ITEM : has\n"Order Item" |o--o| CUSTOMER : ""\nA ||--|| A : self`);
  assert.deepEqual(m.entities.map((e) => e.name), ["CUSTOMER", "LINE-ITEM", "Order Item", "A"]);
  assert.equal(m.entities[0].alias, "Paying customer");
  assert.deepEqual(m.entities[0].attributes.map((a) => [a.type, a.name, a.keys]), [["varchar(255)", "name", ["PK", "FK"]], ["numeric(12,2)", "total", []]]);
  assert.deepEqual(m.relationships.map((r) => [r.fromCard, r.toCard, r.identifying, r.label]), [["N", "1..*", false, "has"], ["0..1", "0..1", true, ""], ["1", "1", true, "self"]]);
  fails(() => parseEr("A {\n uuid id PK"), /line 1: 'A \{': this entity is never closed/);
});

test("class: members split into visibility, name, parameters and type; relation ends and lines", () => {
  const m = parseClass(`class A~T~["Label"] {\n <<abstract>>\n +charge(order: Order) Receipt\n +foo(a: List~int~)* int\n -number: String\n String name$\n}\nclass Z\n<<interface>> Z\nA : +extra\nA "1" *-- "1..*" B : owns\nFoo..|>Z\nFoo--Zoo\nA o-- C`);
  const a = m.classes[0];
  assert.deepEqual([a.label, a.type, a.annotation], ["Label", "T", "abstract"]);
  assert.deepEqual(a.methods.map((x) => [x.visibility, x.name, x.parameters, x.returnType, x.classifier]), [["+", "charge", "order: Order", "Receipt", ""], ["+", "foo", "a: List<int>", "int", "*"]]);
  assert.deepEqual(a.attributes.map((x) => [x.visibility, x.name, x.classifier]), [["-", "number: String", ""], ["", "String name", "$"], ["+", "extra", ""]]);
  assert.equal(m.classes.find((c) => c.id === "Z")!.annotation, "interface");
  assert.deepEqual(m.relations.map((r) => [r.start.id, r.start.type, r.start.multiplicity, r.end.id, r.end.type, r.end.multiplicity, r.dotted]), [
    ["A", "composition", "1", "B", "none", "1..*", false],
    ["Foo", "none", undefined, "Z", "extension", undefined, true],
    ["Foo", "none", undefined, "Zoo", "none", undefined, false],
    ["A", "aggregation", undefined, "C", "none", undefined, false],
  ]);
});

test("state: dots, long names, details, decisions; nested states are refused with a way out", () => {
  const m = parseState(`[*] --> A\nstate "Long name" as B\nA --> B : go: now\nA : some text\nstate c <<choice>>\nB --> c\nc --> [*]`);
  assert.deepEqual(m.states.map((s) => [s.id, s.kind, s.title]), [["start", "start", ""], ["A", "state", "A"], ["B", "state", "Long name"], ["c", "choice", ""], ["end", "end", ""]]);
  assert.deepEqual(m.states[1].detail, ["some text"]);
  assert.equal(m.transitions[1].label, "go: now");
  fails(() => parseState("state Big {\n A --> B\n}"), /line 1: .*nested states are not drawn/);
  fails(() => parseState("start --> B"), /'start' is the name of the \[\*\] dot/);
});

test("sequence: arrows, activation marks, blocks with branches, and the errors that name a line", () => {
  const m = parseSequence(`participant A as App\nactor U as User\nU->>+A: hi: there\nalt yes\n A-->>-U: ok\nelse no\n A-xU: lost\nend\nA-)B: later\nNote over A,B: both`);
  assert.deepEqual(m.participants.map((p) => [p.id, p.label, p.actor]), [["A", "App", false], ["U", "User", true], ["B", "B", false]]);
  const [hi, alt, later] = m.items as [Message, Block, Message];
  assert.deepEqual([hi.kind, hi.text, hi.activate], ["call", "hi: there", true]);
  assert.deepEqual(alt.regions.map((r) => [r.guard, (r.items[0] as Message).kind]), [["yes", "return"], ["no", "lost"]]);
  assert.equal(later.kind, "async");
  fails(() => parseSequence("alt x\n A->>B: y"), /line 1: 'alt x': this 'alt' block is never closed/);
  fails(() => parseSequence("A->>B: y\nelse z"), /line 2: .*only continues an open 'alt'/);
  fails(() => parseSequence("rect rgb(0,0,0)\nA->>B: y\nend"), /use 'focus <label>'/);
});

test("gantt: ids, after, durations that skip weekends, times, and tasks whose names hold arrows", () => {
  const g = parseGantt(`excludes weekends\nsection S\nOne :done, a, 2026-12-03, 3d\nTwo :b, after a, 1w\nMove x -> y :c, 2026-12-01, 2026-12-02\nGo :milestone, crit, after b, 0d\nCall :d, 2026-12-01 14:05, 10m`);
  const [one, two, move, go, call] = g.sections[0].tasks;
  assert.equal(one.end, day("2026-12-08"), "Thu + 3 working days ends at the start of Tuesday");
  assert.equal(two.start, one.end);
  assert.equal(two.end, day("2026-12-17"), "7 working days");
  assert.equal(move.name, "Move x -> y");
  assert.ok(go.milestone && go.crit && go.start === two.end);
  assert.equal(call.end - call.start, 600_000);
  assert.equal(call.start, day("2026-12-01") + (14 * 60 + 5) * 60_000);
  assert.deepEqual(g.links.map((l) => [l.from, l.to]), [["a", "b"], ["b", go.id]]);
  assert.equal(DAY, 86_400_000);
});

test("gantt: bad dates, ids and cycles are errors; a link the dates break is a warning", () => {
  fails(() => parseGantt("A :a, 2026-02-30, 3d"), /'2026-02-30' is not a YYYY-MM-DD date/);
  fails(() => parseGantt("A :a, 2026-02-01, soon"), /end 'soon' is not/);
  fails(() => parseGantt("A :a, after b, 1d\nB :b, after a, 1d"), /depend on themselves/);
  fails(() => parseGantt("A :a, 2026-02-01, 1d\na -> z"), /line 2: .*no task has the id 'z'/);
  const g = parseGantt("A :a, 2026-02-01, 10d\nB :b, 2026-02-02, 2d\na => b : first");
  assert.match(g.warnings[0], /^body line 3: 'B' ends before 'A' does/);
});

const lifelines = (svg: string) => new Map([...svg.matchAll(/<g data-node="([^"]+)"[^>]*><rect x="([\d.-]+)" y="0" width="([\d.]+)"/g)].map((m) => [m[1], +m[2] + +m[3] / 2]));

test("sequence: time runs down, messages span their lifelines, and no label sits on another lifeline", async () => {
  for (const name of ["sequence", "minimal/sequence"]) {
    const { svg, warnings } = await render(ex(name));
    assert.deepEqual(warnings, []);
    const X = lifelines(svg);
    let last = 0;
    for (const m of svg.matchAll(/<g data-edge="([^">]+)>([^"#]+)#\d+"[^>]*><path d="M([\d.-]+),([\d.-]+)H([\d.-]+)".*?<text x="([\d.-]+)" y="[\d.-]+"[^>]*>([^<]*)</g)) {
      const [from, to] = [m[1], m[2]];
      assert.ok(+m[4] > last, "each message is below the one before");
      last = +m[4];
      assert.ok(Math.abs(+m[3] - X.get(from)!) <= 8 && Math.abs(+m[5] - X.get(to)!) <= 12, `${from} -> ${to}`);
      const half = (m[7].length * 10.5 * 0.6) / 2;
      for (const x of X.values()) assert.ok(Math.abs(x - +m[6]) >= half, `'${m[7]}' clears every lifeline`);
    }
    assert.ok(last > 0);
  }
});

test("sequence: a focus block accents its messages and carries its label; nothing else is orange", async () => {
  const { svg } = await render(ex("sequence"));
  assert.match(svg, />2 extra round trips</);
  const orange = [...svg.matchAll(/<g data-edge="[^"]*"[^>]*><path [^>]*stroke="([^"]+)"/g)].filter((m) => m[1] === "#ff8a3d");
  assert.equal(orange.length, 4);
});

test("sequence: legend keys only what is drawn; unbalanced activation and unknown ids are reported", async () => {
  const { svg, warnings } = await render(spec("sequence", "A->>+B: go"));
  assert.ok(svg.includes(">call<") && !svg.includes(">return<") && !svg.includes(">async"));
  assert.ok(warnings.some((w) => /^body line 1: the activation bar on 'B' is never closed/.test(w)), warnings.join());
  await assert.rejects(render(spec("sequence", "A->>B: go", "tags: {C: api}\n")), /tags\.C: not a participant/);
  await assert.rejects(render(spec("sequence", "A->>B: go", "place: {A: at 0 0}\n")), /'sequence' lays itself out/);
});

test("gantt: bars are proportional to time, and a gate's arrow lands on the date it clears", async () => {
  const { svg, warnings } = await render(ex("gantt"));
  assert.deepEqual(warnings, []);
  const bar = (id: string) => {
    const m = svg.match(new RegExp(`<g data-node="${id}"[^>]*>.*?<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)"`))!;
    return { x: +m[1], w: +m[3] };
  };
  const perDay = bar("a1").w / 14;
  assert.ok(Math.abs(bar("c1").w / 30 - perDay) < 0.05);
  assert.ok(Math.abs((bar("b3").x - bar("a1").x) / 52 - perDay) < 0.05);
  const link = svg.match(/<g data-edge="b3>c1"[^>]*><path d="M([\d.]+),/)!;
  assert.ok(Math.abs(+link[1] - (bar("b3").x + bar("b3").w)) < 0.2);
  for (const l of ["done", "in progress", "to do", "gate"]) assert.ok(svg.includes(`>${l}<`), l);
});

test("gantt: the axis fits its span, from minutes to years, with no overlapping tick labels", async () => {
  for (const [from, dur] of [["2026-03-02 14:05", "95m"], ["2026-03-02", "2d"], ["2026-03-02", "12d"], ["2026-03-02", "10w"], ["2026-03-02", "22w"], ["2026-11-02", "52w"], ["2026-03-02", "110w"], ["2026-03-02", "300w"]]) {
    const { svg } = await render(spec("gantt", `A :a, ${from}, ${dur}`));
    const ticks = [...svg.matchAll(/<text x="([\d.]+)" y="35"[^>]*text-anchor="middle">([^<]+)</g)].map((m) => ({ x: +m[1], w: m[2].length * 6 }));
    if (dur !== "300w") assert.ok(ticks.length >= 4 && ticks.length <= 24, `${dur}: ${ticks.length} ticks`);
    for (let i = 1; i < ticks.length; i++) assert.ok(ticks[i].x - ticks[i - 1].x >= (ticks[i].w + ticks[i - 1].w) / 2, `${dur}: ticks ${i - 1} and ${i} overlap`);
  }
});

test("state: a straight run stays straight; the loop between two focus states is accented; self-loops draw", async () => {
  const { svg } = await render(ex("state"));
  for (const e of ["start>Draft", "Draft>Pending", "Pending>Paid", "Paid>Shipped", "Shipped>end"]) {
    const d = svg.match(new RegExp(`<path d="([^"]+)"[^>]*data-edge="${e}"`))![1];
    assert.match(d, /^M[\d.]+,([\d.]+) L[\d.]+,\1$/, e);
  }
  assert.equal((svg.match(/stroke="#ff8a3d"[^>]*data-edge="(Pending>Retry|Retry>Pending)"/g) ?? []).length, 2);
  const loop = await render(spec("state", "A --> A : again", "place: {A: at 0 0}\n"));
  assert.deepEqual(loop.warnings, []);
  assert.match(loop.svg, /data-edge="A>A"/);
  assert.match(await measure(ex("state")), /Pending\s+\d+×6/);
});

test("er, class and state need place, and the error lists the boxes to place", async () => {
  for (const [t, b] of [["er", "A ||--o{ B : x"], ["class", "A <|-- B"], ["state", "A --> B : x"]]) await assert.rejects(render(spec(t, b)), /place: required;[\s\S]*Boxes: A, B/);
});

test("lint: unlabeled associations and transitions; legend colors and focus that match nothing", async () => {
  const w = async (s: string) => (await render(s)).warnings.join("\n");
  assert.match(await w(spec("class", "A --> B", "place: {A: at 0 0, B: right-of A 12}\n")), /A → B: association has no label/);
  assert.match(await w(spec("state", "A --> B", "place: {A: at 0 0, B: right-of A 12}\n")), /A → B: this transition has no event/);
  assert.match(await w(spec("er", "A ||--o{ B : x", "place: {A: at 0 0, B: right-of A 12}\nfocus: [Q]\nlegend: [{red: risky}]\n")), /risky.*nothing in the diagram[\s\S]*|focus: 'Q' matches no box/);
});

test("placement fixes keep the author's own alignment", async () => {
  const { warnings } = await render(spec("state", "A --> B : go", "place: {A: at 0 0, B: 'right-of A 3, center'}\n"));
  assert.ok(warnings.some((x) => x.includes("'B: right-of A 6, center'")), warnings.join("\n"));
});
