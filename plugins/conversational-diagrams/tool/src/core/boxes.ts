import { SpecError, type BodySpec, type SchemaSpec } from "./spec.ts";
import { parseEr } from "./body/er.ts";
import { parseClass, type Member } from "./body/class.ts";
import { parseState, type StateKind } from "./body/state.ts";
import { C, MONO, PALETTE } from "./theme.ts";
import { esc, f1, textWidth } from "./text.ts";
import { MARGIN, header, ledger, legend, legendItems, lintLegend, svgOpen, type Item } from "./frame.ts";
import { lintPlacement, resolve, UNIT, withGap, type Size } from "./place.ts";
import { routeFree, SIDES, type FreeBox, type FreeEdge, type FreeSide } from "./route-free.ts";
import { findHops, pathD, placeLabel, type Rect, type XY } from "./grid/path.ts";

interface Span {
  t: string;
  fill: string;
  weight?: number;
  italic?: boolean;
  underline?: boolean;
}
interface Row {
  key: string;
  glyph?: string;
  name?: string;
  chips?: string[];
  right?: string;
  spans?: Span[];
  muted?: boolean;
  line?: number;
}
interface Section {
  eyebrow?: string;
  rows: Row[];
}
interface BoxM {
  id: string;
  title: string;
  titleItalic?: boolean;
  centered: boolean;
  tag?: string;
  sections: Section[];
  dashed?: boolean;
  dim?: boolean;
  focus?: boolean;
  tint?: boolean;
  state?: StateKind;
  detail?: string[];
  line?: number;
}
type Glyph = "none" | "arrow" | "triangle" | "diamond" | "odiamond" | "dot";
interface EdgeM {
  id: string;
  from: string;
  to: string;
  fromRow?: string;
  toRow?: string;
  dash?: string;
  accent?: boolean;
  start: Glyph;
  end: Glyph;
  startText?: string;
  endText?: string;
  label?: string;
  kind: string;
  line?: number;
}
interface Model {
  type: "er" | "class" | "state" | "schema";
  boxes: Map<string, BoxM>;
  edges: EdgeM[];
  legend: Item[];
  warnings: string[];
}

const ROW_H = { er: 22, class: 18, state: 16, schema: 24 } as const;
const PAD = 12;
const NAME = 12.5;
const TYPE = 10.5;
const EYEBROW = 9;
const DASH = "5 4";

function erModel(spec: BodySpec): Model {
  const m = parseEr(spec.body);
  const boxes = new Map<string, BoxM>();
  const seen = { pk: false, fk: false, join: false, dashed: false, cards: new Set<string>() };
  for (const e of m.entities) {
    const fkAll = e.attributes.length > 1 && e.attributes.every((a) => a.keys.includes("FK"));
    seen.join ||= fkAll;
    const rows: Row[] = e.attributes.map((a) => {
      seen.pk ||= a.keys.includes("PK");
      seen.fk ||= a.keys.includes("FK");
      return { line: a.line, key: a.name, glyph: (a.keys.includes("PK") ? "#" : "") + (a.keys.includes("FK") ? "→" : ""), name: a.name, right: a.type + (a.keys.includes("UK") ? " · unique" : "") };
    });
    boxes.set(e.name, {
      id: e.name,
      title: e.alias || e.name,
      centered: false,
      tag: spec.tags[e.name] ?? (fkAll ? "join" : undefined),
      sections: rows.length ? [{ rows }] : [],
      dashed: fkAll,
      dim: fkAll,
      focus: spec.focus.includes(e.name),
      line: e.line,
    });
  }
  const edges: EdgeM[] = m.relationships.map((r, i) => {
    seen.dashed ||= !r.identifying;
    seen.cards.add(r.fromCard).add(r.toCard);
    return {
      id: `r${i}`,
      from: r.from,
      to: r.to,
      line: r.line,
      dash: r.identifying ? undefined : DASH,
      start: "none",
      end: "none",
      startText: r.fromCard,
      endText: r.toCard,
      label: r.label || undefined,
      kind: r.identifying ? "identifying" : "non-identifying",
    } satisfies EdgeM;
  });
  const legend: Item[] = [];
  if (spec.focus.length) legend.push(boxItem(spec.legend.focus ?? "focus", C.accent));
  if (spec.evidence.length) legend.push(evidenceItem(spec.legend.evidence ?? "evidence for the title"));
  if (seen.join) legend.push(boxItem(spec.legend.join ?? "join table", "#46505f", true));
  if (seen.pk) legend.push(textItem("#", "primary key"));
  if (seen.fk) legend.push(textItem("→", "foreign key"));
  const cards = ["1", "0..1", "N", "1..*"].filter((c) => seen.cards.has(c));
  if (cards.length) legend.push(textItem(cards.join(" "), spec.legend.cardinality ?? "cardinality at each end (N = zero or more)"));
  if (seen.dashed) legend.push(lineItem(spec.legend["non-identifying"] ?? "non-identifying", DASH, "none"));
  return { type: "er", boxes, edges, legend, warnings: [] };
}

function classModel(spec: BodySpec): Model {
  const m = parseClass(spec.body);
  const boxes = new Map<string, BoxM>();
  const vis = new Set<string>();
  const member = (f: Member, main: string, rest: string): Span[] => {
    if (f.visibility) vis.add(f.visibility);
    const s: Span[] = [];
    if (f.visibility) s.push({ t: f.visibility + " ", fill: C.faint });
    s.push({ t: main, fill: C.ink, italic: f.classifier === "*", underline: f.classifier === "$" });
    if (rest) s.push({ t: rest, fill: C.mute });
    return s;
  };
  for (const c of m.classes) {
    const attrs: Row[] = c.attributes.map((a) => {
      const [n, ...t] = a.name.split(":");
      return { line: a.line, key: n.trim().split(/\s+/).pop()!, spans: member(a, n.trim(), t.length ? ": " + t.join(":").trim() : "") };
    });
    const methods: Row[] = c.methods.map((f) => ({ line: f.line, key: f.name, spans: member(f, f.name, `(${f.parameters})${f.returnType ? ": " + f.returnType : ""}`) }));
    const ann = c.annotation;
    boxes.set(c.id, {
      id: c.id,
      title: (c.label || c.id) + (c.type ? `<${c.type}>` : ""),
      titleItalic: ann === "abstract",
      centered: true,
      tag: ann && ann !== "abstract" ? ann : undefined,
      sections: [attrs, methods].filter((r) => r.length).map((rows) => ({ rows })),
      focus: spec.focus.includes(c.id),
      line: c.line,
    });
  }
  const used = new Set<string>();
  const glyphOf = (t: string): Glyph => (t === "extension" ? "triangle" : t === "composition" ? "diamond" : t === "aggregation" ? "odiamond" : t === "dependency" ? "arrow" : t === "lollipop" ? "dot" : "none");
  const edges: EdgeM[] = m.relations.map((r, i) => {
    const t = r.start.type !== "none" ? r.start.type : r.end.type;
    const dotted = r.dotted;
    const kind = t === "extension" ? (dotted ? "implements" : "inherits") : t === "composition" ? "composition" : t === "aggregation" ? "aggregation" : t === "dependency" ? (dotted ? "depends on" : "association") : "association";
    used.add(kind);
    const toward = r.start.type === "extension" ? r.start.id : r.end.id;
    return {
      id: `r${i}`,
      from: r.start.id,
      to: r.end.id,
      line: r.line,
      dash: dotted ? DASH : undefined,
      accent: t === "extension" && spec.focus.includes(toward),
      start: glyphOf(r.start.type),
      end: glyphOf(r.end.type),
      startText: r.start.multiplicity,
      endText: r.end.multiplicity,
      label: r.label || undefined,
      kind,
    } satisfies EdgeM;
  });
  const warnings: string[] = [];
  for (const e of edges)
    if (e.kind === "association" && !e.label && !e.startText && !e.endText) warnings.push(`class ${e.from} → ${e.to}: association has no label or multiplicity; say what it means`);
  const legend: Item[] = [];
  if (spec.focus.length) legend.push(boxItem(spec.legend.focus ?? "focus", C.accent));
  if (spec.evidence.length) legend.push(evidenceItem(spec.legend.evidence ?? "evidence for the title"));
  const REL: [string, string, string | undefined, Glyph][] = [
    ["inherits", "inherits", undefined, "triangle"],
    ["implements", "implements", DASH, "triangle"],
    ["composition", "owns (part dies with whole)", undefined, "diamond"],
    ["aggregation", "has (part lives on)", undefined, "odiamond"],
    ["association", "associated with", undefined, "arrow"],
    ["depends on", "depends on", DASH, "arrow"],
  ];
  for (const [k, label, dash, g] of REL) if (used.has(k)) legend.push(lineItem(spec.legend[k] ?? label, dash, g));
  if (edges.some((e) => e.startText || e.endText)) legend.push(textItem("1..*", "multiplicity"));
  const vl = [["+", "public"], ["-", "private"], ["#", "protected"], ["~", "package"]].filter(([g]) => vis.has(g));
  if (vl.length) legend.push(textItem(vl.map(([g]) => g).join(" "), vl.map(([, n]) => n).join(" / "), C.faint));
  return { type: "class", boxes, edges, legend, warnings };
}

function stateModel(spec: BodySpec): Model {
  const m = parseState(spec.body);
  const boxes = new Map<string, BoxM>();
  for (const s of m.states) boxes.set(s.id, { id: s.id, title: s.title, centered: true, sections: [], state: s.kind, detail: s.detail, focus: spec.focus.includes(s.id), line: s.line });
  const warnings: string[] = [];
  const edges: EdgeM[] = m.transitions.map((t, i) => {
    const plain = boxes.get(t.from)!.state === "start" || boxes.get(t.to)!.state === "end" || boxes.get(t.from)!.state === "fork" || boxes.get(t.to)!.state === "fork";
    if (!t.label && !plain) warnings.push(`state ${t.from} → ${t.to}: this transition has no event; say what triggers it ('${t.from} --> ${t.to} : event')`);
    return {
      id: `t${i}`,
      from: t.from,
      to: t.to,
      start: "none",
      end: "arrow",
      accent: spec.focus.includes(t.from) && spec.focus.includes(t.to),
      label: t.label || undefined,
      kind: "transition",
      line: t.line,
    } satisfies EdgeM;
  });
  const legend: Item[] = [];
  if (spec.focus.length) legend.push(boxItem(spec.legend.focus ?? "focus", C.accent));
  const kinds = new Set(m.states.map((s) => s.kind));
  const dot = (kind: StateKind, label: string): Item => ({ sw: 16, label, swatch: (x, y) => stateMark(kind, { x, y: y - 8 }, 16, 16, PALETTE.light) });
  if (kinds.has("start")) legend.push(dot("start", spec.legend.start ?? "start"));
  if (kinds.has("end")) legend.push(dot("end", spec.legend.end ?? "end"));
  if (kinds.has("choice")) legend.push(dot("choice", spec.legend.choice ?? "decision"));
  return { type: "state", boxes, edges, legend, warnings };
}

function schemaModel(spec: SchemaSpec): Model {
  const warnings: string[] = [];
  const cascadeInto = new Set(spec.fks.filter((f) => /cascade/i.test(f.action ?? "")).map((f) => f.from));
  const fkCols = new Set(spec.fks.flatMap((f) => [`${f.from}.${f.fromCol}`, `${f.to}.${f.toCol}`]));
  const chipsUsed = new Set<string>();
  const boxes = new Map<string, BoxM>();
  for (const [t, cols] of spec.tables) {
    let shown = cols;
    let more = 0;
    if (cols.length > 8) {
      const keep = new Set(cols.filter((c) => c.chips.includes("PK") || fkCols.has(`${t}.${c.name}`)).map((c) => c.name));
      for (const c of cols) if (keep.size < 7) keep.add(c.name);
      shown = cols.filter((c) => keep.has(c.name));
      more = cols.length - shown.length;
      warnings.push(`schema ${t}: ${cols.length} columns; showing ${shown.length} and '+ ${more} more columns' (budget 8)`);
    }
    for (const c of shown) for (const ch of c.chips) chipsUsed.add(ch);
    const rows: Row[] = shown.map((c) => ({ key: c.name, name: c.name, chips: c.chips, right: c.type }));
    if (more) rows.push({ key: "", name: `+ ${more} more columns`, muted: true });
    const sections: Section[] = [{ rows }];
    if (spec.indexes[t]?.length) sections.push({ eyebrow: "INDEXES", rows: spec.indexes[t].map((ix) => ({ key: ix, spans: [{ t: ix, fill: C.mute }] })) });
    boxes.set(t, { id: t, title: t, centered: false, tag: spec.tags[t], sections, focus: spec.focus.includes(t), tint: cascadeInto.has(t) });
  }
  const edges: EdgeM[] = spec.fks.map((f, i) => ({
    id: `fk${i}`,
    from: f.from,
    to: f.to,
    fromRow: f.fromCol,
    toRow: f.toCol,
    accent: /cascade/i.test(f.action ?? ""),
    start: "dot",
    end: "arrow",
    label: f.action,
    kind: /cascade/i.test(f.action ?? "") ? "cascade" : "fk",
  }));
  for (const e of edges) if (!e.label) warnings.push(`schema ${e.from}.${e.fromRow} → ${e.to}.${e.toRow}: no ON DELETE action; reviewers look for it`);
  const legend: Item[] = [];
  if (spec.focus.length) legend.push(boxItem(spec.legend.focus ?? "focus", C.accent));
  if (spec.evidence.length) legend.push(evidenceItem(spec.legend.evidence ?? "evidence for the title"));
  if (edges.some((e) => e.kind === "fk")) legend.push(lineItem(spec.legend.fk ?? "foreign key → referenced column", undefined, "arrow", C.mute, "dot"));
  if (edges.some((e) => e.kind === "cascade")) legend.push(lineItem(spec.legend.cascade ?? "ON DELETE CASCADE: deleting the parent deletes these rows", undefined, "arrow", C.accent, "dot"));
  if (cascadeInto.size) legend.push(boxItem(spec.legend.tint ?? "table that loses rows", C.accent, false, true));
  const CH: Record<string, string> = { PK: "primary key", FK: "foreign key", UQ: "unique", NN: "not null" };
  for (const ch of ["PK", "FK", "UQ", "NN"]) if (chipsUsed.has(ch)) legend.push(chipItem(ch, spec.legend[ch] ?? CH[ch]));
  if (groupsOf(spec).size) legend.push(boxItem(spec.legend.schema ?? "schema", "#46505f", true, false, C.lane));
  return { type: "schema", boxes, edges, legend, warnings };
}

function groupsOf(spec: SchemaSpec): Map<string, string[]> {
  const g = new Map<string, string[]>();
  for (const t of spec.tables.keys()) {
    const dot = t.indexOf(".");
    if (dot < 0) continue;
    const s = t.slice(0, dot);
    if (s === "public") continue;
    g.set(s, [...(g.get(s) ?? []), t]);
  }
  return g;
}

const S1 = (c: string = C.mute) => `stroke="${c}" stroke-width="1.3"`;
function boxItem(label: string, stroke: string, dashed = false, tintOnly = false, fill: string = C.node): Item {
  return {
    sw: 22,
    label,
    swatch: (x, y) =>
      tintOnly
        ? `<rect x="${x}" y="${y - 7}" width="22" height="14" rx="3" fill="${C.node}" stroke="#46505f"/><rect x="${x + 0.5}" y="${y - 6.5}" width="21" height="5" fill="${C.accent}" fill-opacity="0.25"/>`
        : `<rect x="${x}" y="${y - 7}" width="22" height="14" rx="3" fill="${fill}" stroke="${stroke}"${dashed ? ` stroke-dasharray="4 3"` : ""}/>`,
  };
}
const evidenceItem = (label: string): Item => ({ sw: 22, label, swatch: (x, y) => `<rect x="${x}" y="${y - 6}" width="22" height="12" fill="${C.accent}" fill-opacity="0.16"/>` });
function textItem(glyph: string, label: string, color: string = C.mute): Item {
  return { sw: textWidth(glyph, 11, { mono: true }), label, swatch: (x, y) => `<text x="${x}" y="${y + 4}" fill="${color}" font-family="${esc(MONO)}" font-size="11">${esc(glyph)}</text>` };
}
function chipItem(ch: string, label: string): Item {
  const w = chipW(ch);
  return { sw: w, label, swatch: (x, y) => chip(ch, x, y + 4) };
}
function lineItem(label: string, dash: string | undefined, end: Glyph, color: string = C.mute, start: Glyph = "none"): Item {
  return {
    sw: 40,
    label,
    swatch: (x, y) =>
      `<path d="M${x},${y} l40,0" fill="none" ${S1(color)}${dash ? ` stroke-dasharray="${dash}"` : ""}/>` + glyph(end, { x: x + 40, y }, { x: 1, y: 0 }, color) + glyph(start, { x, y }, { x: -1, y: 0 }, color),
  };
}

function glyph(g: Glyph, p: XY, d: XY, color: string): string {
  if (g === "none") return "";
  const n = { x: -d.y, y: d.x };
  const at = (back: number, side: number) => `${f1(p.x - d.x * back + n.x * side)},${f1(p.y - d.y * back + n.y * side)}`;
  if (g === "arrow") return `<path d="M${at(9, -4.5)}L${at(0, 0)}L${at(9, 4.5)}" fill="none" ${S1(color)}/>`;
  if (g === "triangle") return `<path d="M${at(0, 0)}L${at(13, -7)}L${at(13, 7)}Z" fill="${C.bg}" ${S1(color)}/>`;
  if (g === "diamond" || g === "odiamond") return `<path d="M${at(0, 0)}L${at(8, -5)}L${at(16, 0)}L${at(8, 5)}Z" fill="${g === "diamond" ? color : C.bg}" ${S1(color)}/>`;
  return `<circle cx="${at(3, 0).split(",")[0]}" cy="${at(3, 0).split(",")[1]}" r="2.6" fill="${color}"/>`;
}
const chipW = (ch: string) => textWidth(ch, 8, { mono: true, spacing: 0.4 }) + 7;
function chip(ch: string, x: number, baseline: number): string {
  const w = chipW(ch);
  return `<rect x="${f1(x)}" y="${f1(baseline - 9.5)}" width="${f1(w)}" height="12" rx="2" fill="none" stroke="#46505f"/><text x="${f1(x + w / 2)}" y="${f1(baseline - 0.5)}" fill="${C.mute}" font-family="${esc(MONO)}" font-size="8" letter-spacing=".4" text-anchor="middle">${esc(ch)}</text>`;
}

function headerH(b: BoxM, type: Model["type"]): number {
  return b.tag && type !== "schema" ? 44 : 32;
}
function sectionH(s: Section, type: Model["type"]): number {
  const rh = ROW_H[type];
  return (s.eyebrow ? 18 : 0) + s.rows.length * rh + (type === "schema" && !s.eyebrow ? 0 : 12);
}
function boxH(b: BoxM, type: Model["type"]): number {
  if (b.state) return b.state === "state" ? Math.max(48, 32 + b.detail!.length * ROW_H.state) : b.state === "choice" ? 32 : b.state === "fork" ? 8 : 16;
  return headerH(b, type) + b.sections.reduce((a, s) => a + sectionH(s, type), 0) + (b.sections.length ? 0 : 0);
}
function glyphColW(b: BoxM): number {
  const gs = b.sections.flatMap((s) => s.rows.map((r) => r.glyph ?? ""));
  return Math.max(0, ...gs.map((g) => (g ? textWidth(g, 11, { mono: true }) + 6 : 0)));
}
function chipCol(b: BoxM): number {
  const rows = b.sections.flatMap((s) => s.rows).filter((r) => r.chips?.length);
  return Math.max(0, ...rows.map((r) => textWidth(r.name ?? "", NAME, { weight: 600 })));
}
function rowW(r: Row, gw: number, cc = 0): number {
  if (r.spans) return r.spans.reduce((a, s) => a + textWidth(s.t, 11, { mono: true }), 0);
  let w = gw + Math.max(r.chips?.length ? cc : 0, textWidth(r.name ?? "", NAME, { weight: r.muted ? 400 : 500 }));
  if (r.chips?.length) w += 10 + r.chips.reduce((a, c) => a + chipW(c) + 4, 0);
  if (r.right) w += 20 + textWidth(r.right, TYPE, { mono: true });
  return w;
}
function boxW(b: BoxM, type: Model["type"]): number {
  if (b.state === "state") return Math.ceil(Math.max(96, textWidth(b.title, 13, { bold: true }) + 28, ...b.detail!.map((d) => textWidth(d, 10, { mono: true }) + 24)) / 16) * 16;
  if (b.state) return b.state === "choice" ? 32 : b.state === "fork" ? 96 : 16;
  const gw = glyphColW(b);
  const rows = b.sections.flatMap((s) => s.rows);
  const head = Math.max(
    textWidth(b.title, 13, { bold: true }) + (type === "schema" && b.tag ? 16 + textWidth(b.tag.toUpperCase(), EYEBROW, { mono: true, spacing: 1 }) + 8 : 0),
    b.tag && type !== "schema" ? textWidth(b.tag.toUpperCase(), EYEBROW, { mono: true, spacing: 1 }) : 0,
  );
  const cc = chipCol(b);
  return Math.ceil(Math.max(140, head + 2 * PAD, ...rows.map((r) => rowW(r, gw, cc) + 2 * PAD)) / 4) * 4;
}
function rowCenter(b: BoxM, key: string, type: Model["type"]): number | undefined {
  let y = headerH(b, type);
  const rh = ROW_H[type];
  for (const s of b.sections) {
    y += (s.eyebrow ? 18 : 0) + (type === "schema" && !s.eyebrow ? 0 : 6);
    const i = s.rows.findIndex((r) => r.key === key);
    if (i >= 0) return y + i * rh + rh / 2;
    y += s.rows.length * rh + (type === "schema" && !s.eyebrow ? 0 : 6);
  }
  return undefined;
}

export function sizesOf(model: Model): Map<string, Size> {
  return new Map([...model.boxes].map(([id, b]) => [id, { w: boxW(b, model.type), h: boxH(b, model.type) }]));
}

interface Laid {
  boxes: Map<string, FreeBox>;
  routes: Map<string, XY[]>;
  warnings: string[];
}

const SIDE_WORDS = new Set<string>(SIDES);

function layout(model: Model, spec: BodySpec | SchemaSpec): Laid {
  const schema = model.type === "schema";
  const r = resolve(spec.place, sizesOf(model), schema ? 8 : 6);
  if (r.errs.length) throw new SpecError(r.errs);
  const linked = new Set(model.edges.map((e) => `${e.from}|${e.to}`));
  const warnings = lintPlacement(r.boxes, schema ? 4 : 6, [...model.boxes.keys()], linked, 2, spec.place);
  const boxes = new Map<string, FreeBox>([...r.boxes].map(([id, p]) => [id, { id, x: p.x * UNIT, y: p.y * UNIT, w: p.w * UNIT, h: p.h * UNIT, ...((model.boxes.get(id)!.state ?? "state") !== "state" && model.boxes.get(id)!.state !== "fork" ? { center: true } : {}) }]));

  const errs: string[] = [];
  const exits = new Map<string, [FreeSide | undefined, FreeSide | undefined]>();
  for (const [k, v] of Object.entries(spec.exits)) {
    const [f, t] = k.split(">").map((x) => x.trim());
    if (!model.edges.some((e) => e.from === f && e.to === t)) {
      errs.push(`exits: '${k}' names no edge; edges are ${[...new Set(model.edges.map((e) => `${e.from}>${e.to}`))].join(", ")}`);
      continue;
    }
    const w = v.split(/\s+/).filter(Boolean);
    if (!w.length || w.length > 2 || w.some((x) => x !== "any" && !SIDE_WORDS.has(x))) {
      errs.push(`exits.${k}: '${v}': expected '<side> [<side>]' with sides top|bottom|left|right|any`);
      continue;
    }
    const side = (x: string | undefined) => (x === undefined || x === "any" ? undefined : (x as FreeSide));
    exits.set(k, [side(w[0]), side(w[1])]);
  }
  if (errs.length) throw new SpecError(errs);

  const extra: Rect[] = [];
  if (spec.type === "schema")
    for (const [, tables] of groupsOf(spec)) {
      const bs = tables.map((t) => boxes.get(t)!);
      const x0 = Math.min(...bs.map((b) => b.x)) - 14;
      const x1 = Math.max(...bs.map((b) => b.x + b.w)) + 14;
      const y0 = Math.min(...bs.map((b) => b.y)) - 30;
      extra.push({ x: x0, y: y0, w: x1 - x0, h: 22 });
    }

  const edges: FreeEdge[] = model.edges.map((e) => {
    const ex = exits.get(`${e.from}>${e.to}`);
    const rowY = (id: string, row: string | undefined) => (row === undefined ? undefined : boxes.get(id)!.y + rowCenter(model.boxes.get(id)!, row, model.type)!);
    return {
      id: e.id,
      from: e.from,
      to: e.to,
      fromY: rowY(e.from, e.fromRow),
      toY: rowY(e.to, e.toRow),
      fromSides: ex?.[0] ? [ex[0]] : undefined,
      toSides: ex?.[1] ? [ex[1]] : undefined,
      accent: e.accent,
    };
  });
  const rt = routeFree(boxes, edges, { stub: schema ? 16 : 20, extra, centerPull: model.type === "state" ? 1.2 : undefined });
  return { boxes, routes: rt.routes, warnings: [...warnings, ...rt.warnings] };
}

const modelOf = (spec: BodySpec | SchemaSpec): Model => (spec.type === "schema" ? schemaModel(spec) : spec.type === "er" ? erModel(spec) : spec.type === "class" ? classModel(spec) : stateModel(spec));

export function measureBoxes(spec: BodySpec | SchemaSpec): string {
  const model = modelOf(spec);
  const sizes = sizesOf(model);
  const schema = model.type === "schema";
  const lines = [`unit ${UNIT} px; default gap ${schema ? 8 : 6}; min gap ${schema ? 4 : 6} between boxes an edge joins, 2 otherwise`];
  let placed: Map<string, { x: number; y: number }> | undefined;
  if (Object.keys(spec.place).length) {
    const r = resolve(spec.place, sizes, schema ? 8 : 6);
    if (r.errs.length) lines.push(...r.errs.map((e) => `error: ${e}`));
    else placed = r.boxes;
  }
  const idW = Math.max(...[...sizes.keys()].map((k) => k.length));
  for (const [id, s] of sizes) {
    const p = placed?.get(id);
    lines.push(`${id.padEnd(idW)}  ${`${Math.ceil(s.w / UNIT - 1e-6)}×${Math.ceil(s.h / UNIT - 1e-6)}`.padStart(6)}${p ? `  at ${p.x} ${p.y}` : ""}`);
  }
  lines.push("edges: " + model.edges.map((e) => `${e.from}>${e.to}`).join(", "));
  return lines.join("\n");
}

export const RESTRUCTURE = "[restructure]";

function crossingPairs(polys: XY[][]): [number, number][] {
  const segs = (p: XY[]) => p.slice(1).map((b, i) => [p[i], b] as const);
  const out: [number, number][] = [];
  for (let i = 0; i < polys.length; i++)
    for (let j = i + 1; j < polys.length; j++) {
      const hit = segs(polys[i]).some(([a, b]) =>
        segs(polys[j]).some(([c, d]) => {
          const [h, v] = Math.abs(a.y - b.y) < 0.01 ? [[a, b], [c, d]] : [[c, d], [a, b]];
          if (Math.abs(h[0].y - h[1].y) > 0.01 || Math.abs(v[0].x - v[1].x) > 0.01) return false;
          const x = v[0].x;
          const y = h[0].y;
          return x > Math.min(h[0].x, h[1].x) + 1 && x < Math.max(h[0].x, h[1].x) - 1 && y > Math.min(v[0].y, v[1].y) + 1 && y < Math.max(v[0].y, v[1].y) - 1;
        }),
      );
      if (hit) out.push([i, j]);
    }
  return out;
}

export function renderBoxes(spec: BodySpec | SchemaSpec): { svg: string; warnings: string[] } {
  const model = modelOf(spec);
  if (!Object.keys(spec.place).length)
    throw new SpecError([`place: required; a map of box -> 'at X Y' or '<below|above|right-of|left-of> <box> [gap], <edge>' (the measure command prints box sizes). Boxes: ${[...model.boxes.keys()].join(", ")}`]);
  const warnings = [...model.warnings];

  const budget = { er: [9, 12], class: [7, 8], state: [9, 12], schema: [5, 6] }[model.type];
  if (model.boxes.size > budget[0]) warnings.push(`${model.type}: ${model.boxes.size} boxes, budget ${budget[0]}; split by ${model.type === "schema" ? "subsystem" : model.type === "class" ? "package" : model.type === "state" ? "phase" : "cluster"}`);
  if (model.edges.length > budget[1]) warnings.push(`${model.type}: ${model.edges.length} edges, budget ${budget[1]}`);
  if (model.type === "class")
    for (const b of model.boxes.values()) for (const s of b.sections) if (s.rows.length > 5) warnings.push(`class ${b.id}: ${s.rows.length} members in one compartment, budget 5`);

  for (const id of spec.focus) if (!model.boxes.has(id)) warnings.push(`focus: '${id}' matches no box in the diagram (${[...model.boxes.keys()].join(", ")})`);
  const evidence = new Set(spec.evidence);
  const found = new Set<string>();

  const L = layout(model, spec);
  warnings.push(...L.warnings);
  const xsAll: number[] = [];
  const ysAll: number[] = [];
  for (const b of L.boxes.values()) xsAll.push(b.x - 14, b.x + b.w + 14), ysAll.push(b.y - (spec.type === "schema" && groupsOf(spec).size ? 30 : 0), b.y + b.h + 14);
  for (const pts of L.routes.values()) for (const p of pts) xsAll.push(p.x - 10, p.x + 10), ysAll.push(p.y - 10, p.y + 10);
  const ex0 = Math.min(...xsAll);
  const ey0 = Math.min(...ysAll);
  const extentW = Math.max(...xsAll) - ex0;
  const extentH = Math.max(...ysAll) - ey0;
  const contentW = Math.max(extentW, 560);
  const head = header(spec.title, spec.subtitle, MARGIN, contentW);
  const ox = MARGIN - ex0;
  const oy = head.height + 20 - ey0;
  const S = (x: number, y: number): XY => ({ x: ox + x, y: oy + y });
  const out: string[] = [];

  if (spec.type === "schema")
    for (const [name, tables] of groupsOf(spec)) {
      const bs = tables.map((t) => L.boxes.get(t)!);
      const x0 = Math.min(...bs.map((b) => b.x)) - 14;
      const x1 = Math.max(...bs.map((b) => b.x + b.w)) + 14;
      const y0 = Math.min(...bs.map((b) => b.y)) - 30;
      const y1 = Math.max(...bs.map((b) => b.y + b.h)) + 14;
      const p = S(x0, y0);
      out.push(`<rect x="${f1(p.x)}" y="${f1(p.y)}" width="${f1(x1 - x0)}" height="${f1(y1 - y0)}" rx="8" fill="${C.lane}" stroke="#46505f" stroke-dasharray="4 4"/>`);
      out.push(`<text x="${f1(p.x + 12)}" y="${f1(p.y + 17)}" fill="${C.mute}" font-family="${esc(MONO)}" font-size="${EYEBROW}" letter-spacing="1">${esc(name.toUpperCase())}</text>`);
      for (const [id, b] of L.boxes) if (!tables.includes(id) && b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0) warnings.push(`schema ${name}: '${id}' sits inside the ${name} group's frame; place it outside the group or move it into the schema`);
    }

  const em = new Map(model.edges.map((e) => [e.id, e]));
  const screen = [...L.routes].map(([id, pts]) => {
    const e = em.get(id)!;
    return { e, pts: pts.map((p) => S(p.x, p.y)), weight: e.accent ? 3 : e.dash ? 1 : 2 };
  });
  const hops = findHops(screen);
  const nHops = hops.reduce((a, h) => a + h.length, 0);
  if (nHops)
    for (const [i, j] of crossingPairs(screen.map((x) => x.pts)))
      warnings.push(`${RESTRUCTURE} ${screen[i].e.from} → ${screen[i].e.to} crosses ${screen[j].e.from} → ${screen[j].e.to}; swap two boxes, put one box on the other side of its partner, or use exits; a gap change won't remove a crossing`);
  const segs = (pts: XY[]) => pts.slice(1).map((b, i) => [pts[i], b] as const);
  for (let i = 0; i < screen.length; i++)
    for (let j = i + 1; j < screen.length; j++) {
      const shared = segs(screen[i].pts).some(([a, b]) =>
        segs(screen[j].pts).some(([c, d]) => {
          if (Math.abs(a.x - b.x) < 0.5 && Math.abs(c.x - d.x) < 0.5 && Math.abs(a.x - c.x) < 2)
            return Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 2;
          if (Math.abs(a.y - b.y) < 0.5 && Math.abs(c.y - d.y) < 0.5 && Math.abs(a.y - c.y) < 2)
            return Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 2;
          return false;
        }),
      );
      if (shared) warnings.push(`${model.type}: ${screen[i].e.from} → ${screen[i].e.to} and ${screen[j].e.from} → ${screen[j].e.to} share a stroke; place their boxes so the edges don't run together`.replace(/^/, `${RESTRUCTURE} `));
    }
  for (const s of screen) {
    const bends = s.pts.length - 2;
    if (model.type !== "schema" && bends > 2) warnings.push(`${model.type} ${s.e.from} → ${s.e.to}: ${bends} bends; put the two boxes in a shared row or column, or face each other's sides`.replace(/^/, `${RESTRUCTURE} `));
  }
  const obstacles: Rect[] = [...L.boxes.values()].map((b) => ({ ...S(b.x, b.y), w: b.w, h: b.h }));
  const taken: Rect[] = [];
  const placeOrder = Object.keys(spec.place);
  const gapFix = (p: string, q: string, need: number) => {
    const [a, b] = placeOrder.indexOf(p) < placeOrder.indexOf(q) ? [p, q] : [q, p];
    const A = L.boxes.get(a)!;
    const B = L.boxes.get(b)!;
    const side = B.x >= A.x + A.w ? "right-of" : B.x + B.w <= A.x ? "left-of" : B.y >= A.y + A.h ? "below" : "above";
    const gapNow = side === "right-of" ? B.x - A.x - A.w : side === "left-of" ? A.x - B.x - B.w : side === "below" ? B.y - A.y - A.h : A.y - B.y - B.h;
    const units = Math.max(Math.ceil(need / UNIT), Math.round(gapNow / UNIT) + 2);
    const along = side === "right-of" || side === "left-of";
    const edge = along ? (Math.abs(A.y + A.h - B.y - B.h) < 1 && Math.abs(A.y - B.y) >= 1 ? "bottom" : "top") : Math.abs(A.x + A.w - B.x - B.w) < 1 && Math.abs(A.x - B.x) >= 1 ? "right" : "left";
    const clause = spec.place[b].split(";")[0].split(",")[0].trim().split(/\s+/);
    const now = `the ${Math.round(gapNow / UNIT)}-unit gap between ${a} and ${b}`;
    return clause[0] === side && clause[1] === a ? `${now}; e.g. '${b}: ${withGap(spec.place[b], side, a, units, edge)}'` : `${now}; widen the clause that separates them to ${units} units`;
  };
  const spacingFix = (e: EdgeM, labelW: number, spts: XY[]) => {
    const pts = spts.map((p) => ({ x: p.x - ox, y: p.y - oy }));
    const head = `place: ${e.from} → ${e.to}: no clear spot for label '${e.label}'`;
    const segs = pts.slice(1).map((q, k) => ({ a: pts[k], b: q, len: Math.abs(q.x - pts[k].x) + Math.abs(q.y - pts[k].y) })).sort((u, v) => v.len - u.len);
    const bs = [...L.boxes.values()];
    const ends = [e.startText, e.endText].map((t) => (t ? textWidth(t, 10, { mono: true }) + 12 : 0));
    for (const { a, b } of segs) {
      const horizontal = Math.abs(a.y - b.y) < 0.5;
      const [lo, hi] = horizontal ? [Math.min(a.x, b.x), Math.max(a.x, b.x)] : [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      const c = horizontal ? a.y : a.x;
      const spans = (bx: FreeBox, along: boolean) => (along ? bx.x < hi && bx.x + bx.w > lo : bx.y < hi && bx.y + bx.h > lo);
      const before = bs.filter((bx) => (horizontal ? bx.y + bx.h <= c : bx.x + bx.w <= c) && spans(bx, horizontal)).sort((u, v) => (horizontal ? v.y + v.h - u.y - u.h : v.x + v.w - u.x - u.w))[0];
      const after = bs.filter((bx) => (horizontal ? bx.y >= c : bx.x >= c) && spans(bx, horizontal)).sort((u, v) => (horizontal ? u.y - v.y : u.x - v.x))[0];
      const startB = bs.filter((bx) => (horizontal ? bx.x + bx.w <= lo + 1 && bx.y <= c && bx.y + bx.h >= c : bx.y + bx.h <= lo + 1 && bx.x <= c && bx.x + bx.w >= c)).sort((u, v) => (horizontal ? v.x + v.w - u.x - u.w : v.y + v.h - u.y - u.h))[0];
      const endB = bs.filter((bx) => (horizontal ? bx.x >= hi - 1 && bx.y <= c && bx.y + bx.h >= c : bx.y >= hi - 1 && bx.x <= c && bx.x + bx.w >= c)).sort((u, v) => (horizontal ? u.x - v.x : u.y - v.y))[0];
      if (startB && endB && startB !== endB) return `${head} on the run between ${startB.id} and ${endB.id}: ${gapFix(startB.id, endB.id, (horizontal ? labelW : 13) + 2 * 20 + 16 + (horizontal ? ends[0] + ends[1] : 24))}`;
      if (!horizontal && before && after) return `${head} beside its run between ${before.id} and ${after.id}: ${gapFix(before.id, after.id, labelW + 56)}`;
    }
    return `${head}; give its route more room`;
  };

  const ends: string[] = [];
  const labels: string[] = [];
  const order = screen.map((_, i) => i).sort((a, b) => screen[a].weight - screen[b].weight);
  for (const i of order) {
    const { e, pts } = screen[i];
    const color = e.accent ? C.accent : C.mute;
    out.push(`<path d="${pathD(pts, hops[i])}" fill="none" stroke="${color}" stroke-width="${e.accent ? 1.8 : 1.3}"${e.dash ? ` stroke-dasharray="${e.dash}"` : ""} data-edge="${esc(e.from)}>${esc(e.to)}"${lineAttr(e.line)}/>`);
    const n = pts.length;
    const unit = (a: XY, b: XY) => {
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
    };
    const dEnd = unit(pts[n - 2], pts[n - 1]);
    const dStart = unit(pts[1], pts[0]);
    ends.push(glyph(e.end, pts[n - 1], dEnd, color), glyph(e.start, pts[0], dStart, color));
    for (const [t, p, d] of [[e.startText, pts[0], dStart], [e.endText, pts[n - 1], dEnd]] as [string | undefined, XY, XY][]) {
      if (!t) continue;
      const back = 20;
      const w = textWidth(t, 10, { mono: true });
      const side = { x: -d.y, y: d.x };
      const c = { x: p.x - d.x * back + side.x * (w / 2 + 6), y: p.y - d.y * back + side.y * 9 };
      ends.push(`<text x="${f1(c.x)}" y="${f1(c.y + 3.5)}" fill="${C.mute}" font-family="${esc(MONO)}" font-size="10" text-anchor="middle">${esc(t)}</text>`);
      taken.push({ x: c.x - w / 2, y: c.y - 6, w, h: 12 });
    }
    if (e.label) {
      const t = e.label.toUpperCase();
      const w = textWidth(t, 9, { mono: true, spacing: 0.8 }) + 8;
      const lines: Rect[] = screen
        .filter((o) => o.e !== e)
        .flatMap((o) => o.pts.slice(1).map((b, k) => ({ x: Math.min(b.x, o.pts[k].x) - 1, y: Math.min(b.y, o.pts[k].y) - 1, w: Math.abs(b.x - o.pts[k].x) + 2, h: Math.abs(b.y - o.pts[k].y) + 2 })));
      const spot = e.from === e.to && !e.fromRow ? loopLabel(pts, w) : placeLabel(pts, w, 13, [...obstacles, ...lines], taken);
      const pill = { x: spot.x - w / 2, y: spot.y - 6.5, w, h: 13 };
      const onLine = pts.slice(1).some((b, k) => {
        const a = pts[k];
        const horizontal = Math.abs(a.y - b.y) < 0.5;
        return horizontal ? Math.abs(spot.y - a.y) < 1 && spot.x >= Math.min(a.x, b.x) && spot.x <= Math.max(a.x, b.x) : Math.abs(spot.x - a.x) < 1 && spot.y >= Math.min(a.y, b.y) && spot.y <= Math.max(a.y, b.y);
      });
      const detached =
        e.from !== e.to &&
        !onLine &&
        !pts.slice(1).some((b, k) => {
          const a = pts[k];
          const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
          const horizontal = Math.abs(a.y - b.y) < 0.5;
          const near = horizontal ? Math.abs(spot.y - a.y) < 14 && spot.x >= Math.min(a.x, b.x) - 1 && spot.x <= Math.max(a.x, b.x) + 1 : Math.abs(spot.x - a.x) < w / 2 + 8 && spot.y >= Math.min(a.y, b.y) - 1 && spot.y <= Math.max(a.y, b.y) + 1;
          return near && len >= (horizontal ? w : 13 + 16);
        });
      const clash = detached || [...obstacles, ...lines, ...taken].some((r) => pill.x < r.x + r.w && r.x < pill.x + pill.w && pill.y < r.y + r.h && r.y < pill.y + pill.h);
      if (clash) warnings.push(spacingFix(e, w, pts));
      taken.push(pill);
      labels.push(`<rect x="${f1(spot.x - w / 2)}" y="${f1(spot.y - 6.5)}" width="${f1(w)}" height="13" fill="${C.bg}"/><text x="${f1(spot.x)}" y="${f1(spot.y + 3.2)}" fill="${e.accent ? C.accent : C.mute}" font-family="${esc(MONO)}" font-size="9" letter-spacing=".8" text-anchor="middle">${esc(t)}</text>`);
    }
  }
  out.push(...ends, ...labels);

  for (const [id, b] of L.boxes) out.push(drawBox(model.boxes.get(id)!, model.type, S(b.x, b.y), b.w, b.h, evidence, found));
  for (const e of spec.evidence) if (!found.has(e)) warnings.push(`evidence: '${e}' matches no row in the diagram`);
  warnings.push(...lintLegend(spec.legendEntries, out.join("")));

  let H = head.height + 20 + extentH;
  if (spec.notes.length) {
    const lg = ledger(spec.notes.map((t, i) => ({ n: i + 1, color: C.ink, text: t })), MARGIN, H + 34, contentW, (spec.legend.notes ?? "NOTES").toUpperCase());
    out.push(lg.svg);
    H += 34 + lg.height;
  }
  const lg = legend([...model.legend, ...legendItems(spec.legendEntries)], MARGIN, H + 20, contentW);
  out.push(lg.svg);
  H += 20 + lg.height + MARGIN - 8;
  const right = Math.max(...taken.map((r) => r.x + r.w), 0);
  const W = Math.max(MARGIN * 2 + contentW, right + MARGIN);
  return { svg: [svgOpen(W, H, ` data-diagram="${spec.type}"`), head.svg, ...out, "</svg>"].join("\n"), warnings };
}

function loopLabel(pts: XY[], w: number): XY {
  const [a, b] = [pts[1], pts[2]];
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (Math.abs(a.y - b.y) < 0.5) return { x: m.x, y: m.y + (a.y < pts[0].y ? -11 : 11) };
  return { x: m.x + (a.x < pts[0].x ? -1 : 1) * (w / 2 + 6), y: m.y };
}

const lineAttr = (n: number | undefined) => (n === undefined ? "" : ` data-line="${n}"`);

function stateMark(kind: StateKind, p: XY, w: number, h: number, color: string): string {
  const [cx, cy] = [p.x + w / 2, p.y + h / 2];
  if (kind === "start") return `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="7" fill="${color}"/>`;
  if (kind === "end") return `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="7.3" fill="${C.bg}" stroke="${color}" stroke-width="1.4"/><circle cx="${f1(cx)}" cy="${f1(cy)}" r="4" fill="${color}"/>`;
  if (kind === "choice") return `<path d="M${f1(cx)},${f1(p.y)}L${f1(p.x + w)},${f1(cy)}L${f1(cx)},${f1(p.y + h)}L${f1(p.x)},${f1(cy)}Z" fill="${C.node}" stroke="${color}" stroke-width="1.3"/>`;
  return `<rect x="${f1(p.x)}" y="${f1(p.y)}" width="${f1(w)}" height="${f1(h)}" rx="3" fill="${color}"/>`;
}

function drawBox(b: BoxM, type: Model["type"], p: XY, w: number, h: number, evidence: Set<string>, found: Set<string>): string {
  const o: string[] = [`<g data-node="${esc(b.id)}"${lineAttr(b.line)}>`];
  const stroke = b.focus ? C.accent : "#46505f";
  if (b.state && b.state !== "state") return o[0] + stateMark(b.state, p, w, h, b.focus ? C.accent : PALETTE.light) + "</g>";
  if (b.state) {
    const cx = p.x + w / 2;
    const top = p.y + (h - b.detail!.length * ROW_H.state) / 2 + 4.5;
    o.push(`<rect x="${f1(p.x)}" y="${f1(p.y)}" width="${f1(w)}" height="${f1(h)}" rx="10" fill="${C.node}" stroke="${stroke}" stroke-width="${b.focus ? 2 : 1}"/>`);
    if (b.focus) o.push(`<rect x="${f1(p.x)}" y="${f1(p.y)}" width="${f1(w)}" height="${f1(h)}" rx="10" fill="${C.accent}" fill-opacity="0.1"/>`);
    o.push(`<text x="${f1(cx)}" y="${f1(top)}" fill="${C.ink}" font-size="13" font-weight="700" text-anchor="middle">${esc(b.title)}</text>`);
    b.detail!.forEach((d, i) => o.push(`<text x="${f1(cx)}" y="${f1(top + 15.5 + i * ROW_H.state)}" fill="${C.mute}" font-family="${esc(MONO)}" font-size="10" text-anchor="middle">${esc(d)}</text>`));
    return o.join("") + "</g>";
  }
  const hh = headerH(b, type);
  o.push(`<rect x="${f1(p.x)}" y="${f1(p.y)}" width="${f1(w)}" height="${f1(h)}" rx="6" fill="${b.dim ? C.nodeDim : C.node}" stroke="${stroke}" stroke-width="${b.focus ? 2 : 1}"${b.dashed ? ` stroke-dasharray="5 3"` : ""}/>`);
  if (b.focus || b.tint) o.push(`<path d="M${f1(p.x + 1)},${f1(p.y + hh)}V${f1(p.y + 6)}q0,-5 5,-5H${f1(p.x + w - 6)}q5,0 5,5V${f1(p.y + hh)}Z" fill="${C.accent}" fill-opacity="${b.focus ? 0.12 : 0.2}"/>`);
  const tagColor = b.focus ? C.accent : C.mute;
  const nameAttrs = `fill="${C.ink}" font-size="13" font-weight="700"${b.titleItalic ? ' font-style="italic"' : ""}`;
  const cx = b.centered ? p.x + w / 2 : p.x + PAD;
  const anchor = b.centered ? ' text-anchor="middle"' : "";
  if (b.tag && type !== "schema") {
    const t = type === "class" ? `«${b.tag}»` : b.tag.toUpperCase();
    o.push(`<text x="${f1(cx)}" y="${f1(p.y + 17)}" fill="${tagColor}" font-family="${esc(MONO)}" font-size="${EYEBROW}" letter-spacing="1"${anchor}>${esc(t)}</text>`);
    o.push(`<text x="${f1(cx)}" y="${f1(p.y + 34)}" ${nameAttrs}${anchor}>${esc(b.title)}</text>`);
  } else {
    o.push(`<text x="${f1(cx)}" y="${f1(p.y + 21)}" ${nameAttrs}${anchor}>${esc(b.title)}</text>`);
    if (b.tag) o.push(`<text x="${f1(p.x + w - PAD)}" y="${f1(p.y + 20)}" fill="${tagColor}" font-family="${esc(MONO)}" font-size="${EYEBROW}" letter-spacing="1" text-anchor="end">${esc(b.tag.toUpperCase())}</text>`);
  }
  const gw = glyphColW(b);
  const cc = chipCol(b);
  const rh = ROW_H[type];
  let y = p.y + hh;
  for (const s of b.sections) {
    if (b.sections.length || y > p.y + hh - 0.5) o.push(`<path d="M${f1(p.x)},${f1(y)}H${f1(p.x + w)}" stroke="${b.focus ? C.accent : "#46505f"}" stroke-opacity="${b.focus ? 0.6 : 1}"/>`);
    const tight = type === "schema" && !s.eyebrow;
    if (s.eyebrow) {
      o.push(`<text x="${f1(p.x + PAD)}" y="${f1(y + 15)}" fill="${C.faint}" font-family="${esc(MONO)}" font-size="8.5" letter-spacing="1">${esc(s.eyebrow)}</text>`);
      y += 18;
    }
    if (!tight) y += 6;
    s.rows.forEach((r, i) => {
      if (r.line !== undefined) o.push(`<g data-line="${r.line}">`);
      drawRow(r, i);
      if (r.line !== undefined) o.push("</g>");
    });
    function drawRow(r: Row, i: number) {
      const ry = y + i * rh;
      const base = ry + rh / 2 + 4;
      const ev = evidence.has(`${b.id}.${r.key}`);
      if (ev) found.add(`${b.id}.${r.key}`);
      if (ev) o.push(`<rect x="${f1(p.x + 1)}" y="${f1(ry)}" width="${f1(w - 2)}" height="${rh}" fill="${C.accent}" fill-opacity="0.16"/>`);
      else if (tight && i % 2 === 1) o.push(`<rect x="${f1(p.x + 1)}" y="${f1(ry)}" width="${f1(w - 2)}" height="${rh}" fill="#ffffff" fill-opacity="0.025"/>`);
      const nameFill = ev ? C.accent : r.muted ? C.mute : C.ink;
      if (r.spans) {
        const ts = r.spans
          .map((sp) => `<tspan fill="${ev && sp.fill === C.ink ? C.accent : sp.fill}"${sp.italic ? ' font-style="italic"' : ""}${sp.underline ? ' text-decoration="underline"' : ""}>${esc(sp.t)}</tspan>`)
          .join("");
        o.push(`<text x="${f1(p.x + PAD)}" y="${f1(base)}" font-family="${esc(MONO)}" font-size="11" xml:space="preserve">${ts}</text>`);
        return;
      }
      let x = p.x + PAD;
      if (r.glyph) o.push(`<text x="${f1(x)}" y="${f1(base)}" fill="${C.mute}" font-family="${esc(MONO)}" font-size="11">${esc(r.glyph)}</text>`);
      x += gw;
      o.push(`<text x="${f1(x)}" y="${f1(base)}" fill="${nameFill}" font-size="${NAME}" font-weight="${ev ? 600 : r.muted ? 400 : 500}">${esc(r.name ?? "")}</text>`);
      x += (r.chips?.length ? cc : textWidth(r.name ?? "", NAME, { weight: ev ? 600 : 500 })) + 10;
      for (const c of r.chips ?? []) {
        o.push(chip(c, x, base));
        x += chipW(c) + 4;
      }
      if (r.right) o.push(`<text x="${f1(p.x + w - PAD)}" y="${f1(base)}" fill="${C.faint}" font-family="${esc(MONO)}" font-size="${TYPE}" text-anchor="end">${esc(r.right)}</text>`);
    }
    y += s.rows.length * rh + (tight ? 0 : 6);
  }
  o.push("</g>");
  return o.join("");
}

