import { parse as parseYaml } from "yaml";
import { PALETTE, STATUSES, type StatusStyle } from "./theme.ts";

export type EdgeKind = "solid" | "dashed" | "focus";
export const BODY_TYPES = ["sequence", "er", "gantt", "class", "state"] as const;
export type BodyType = (typeof BODY_TYPES)[number];
export const PLACED_BODY = ["er", "class", "state"] as const satisfies readonly BodyType[];

export interface Axis {
  name?: string;
  items: string[];
  sub: Record<string, string>;
  auto: boolean;
}

export interface GridNode {
  id: string;
  title: string;
  sub?: string;
  tag?: string;
  status?: string;
  owner?: string;
  pips?: number;
  badge?: string;
  chips?: [string | undefined, string | undefined];
  note?: string;
  risk?: boolean;
  lane: number;
  rank: number;
  span: number;
  order: number;
}

export interface GridEdge {
  id?: string;
  from: string;
  to: string;
  kind: EdgeKind;
  label?: string;
  status?: string;
}

export interface LegendEntry {
  swatch: "node" | "edge" | "dashed" | "focus" | "text";
  color?: string;
  label: string;
}

interface Common {
  title: string;
  subtitle?: string;
  legend: Record<string, string>;
  statuses: Record<string, StatusStyle>;
  bytes: number;
}

export interface GridSpec extends Common {
  type: "grid";
  flow: "down" | "right";
  ranks: Axis;
  lanes: Axis;
  fit: "equal" | "content";
  nodes: GridNode[];
  edges: GridEdge[];
  focusNodes: Set<string>;
  pipsMax: number;
  notes: string[];
}

export interface BodySpec extends Common {
  type: BodyType;
  body: string;
  focus: string[];
  legendEntries: LegendEntry[];
  notes: string[];
  evidence: string[];
  tags: Record<string, string>;
  place: Record<string, string>;
  exits: Record<string, string>;
}

export interface SchemaColumn {
  name: string;
  type: string;
  chips: string[];
}
export interface SchemaFk {
  from: string;
  fromCol: string;
  to: string;
  toCol: string;
  action?: string;
}
export interface SchemaSpec extends Common {
  type: "schema";
  tables: Map<string, SchemaColumn[]>;
  indexes: Record<string, string[]>;
  fks: SchemaFk[];
  place: Record<string, string>;
  exits: Record<string, string>;
  focus: string[];
  evidence: string[];
  tags: Record<string, string>;
  legendEntries: LegendEntry[];
  notes: string[];
}

export type Spec = GridSpec | BodySpec | SchemaSpec;

export class SpecError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.map((p) => "• " + p).join("\n"));
    this.problems = problems;
    this.name = "SpecError";
  }
}

export const TOP_KEYS = ["type", "title", "subtitle", "legend", "statuses", "flow", "rows", "cols", "fit", "nodes", "edges", "focus", "pips_max", "body", "notes", "evidence", "tags", "place", "exits", "tables", "fks", "indexes"];
export const NODE_KEYS = ["title", "row", "col", "sub", "tag", "status", "owner", "pips", "badge", "chips", "note", "risk", "span", "band", "after"];
export const EDGE_KEYS = ["from", "to", "kind", "label", "status"];

function suggest(k: string, allowed: string[]): string {
  const near = allowed.find((a) => a.startsWith(k.slice(0, 3)) || k.startsWith(a.slice(0, 3)));
  return near ? ` (did you mean '${near}'?)` : ` (allowed: ${allowed.join(", ")})`;
}

const EDGE_RE = /^(.+?)\s*(->|\.\.>|=>)\s*(.+?)$/;

export function parseEdgeString(s: string): { from: string[]; to: string[]; kind: EdgeKind; label?: string; status?: string } | null {
  let rest = s.trim();
  let status: string | undefined;
  const st = rest.match(/\[([\w-]+)\]\s*$/);
  if (st) {
    status = st[1];
    rest = rest.slice(0, st.index).trim();
  }
  const m = rest.match(EDGE_RE);
  if (!m) return null;
  let rhs = m[3];
  let label: string | undefined;
  const colon = rhs.indexOf(":");
  if (colon >= 0) {
    label = rhs.slice(colon + 1).trim() || undefined;
    rhs = rhs.slice(0, colon).trim();
  }
  const ids = (x: string) => x.split(",").map((t) => t.trim()).filter(Boolean);
  const kind: EdgeKind = m[2] === "->" ? "solid" : m[2] === "=>" ? "focus" : "dashed";
  return { from: ids(m[1]), to: ids(rhs), kind, label, status };
}

function axisOf(v: unknown, path: string, errs: string[]): Axis | null {
  if (v === undefined) return null;
  if (v === "auto") return { items: [], sub: {}, auto: true };
  if (Array.isArray(v)) return { items: v.map(String), sub: {}, auto: false };
  if (typeof v === "object" && v) {
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (!["axis", "items", "sub"].includes(k)) errs.push(`${path}.${k}: unknown key${suggest(k, ["axis", "items", "sub"])}`);
    const auto = o.items === "auto";
    const items = auto ? [] : Array.isArray(o.items) ? o.items.map(String) : [];
    if (!auto && !Array.isArray(o.items)) errs.push(`${path}.items: expected a list of labels or 'auto'`);
    const sub: Record<string, string> = {};
    if (o.sub && typeof o.sub === "object") for (const [k, s] of Object.entries(o.sub)) sub[k] = String(s);
    return { name: o.axis ? String(o.axis) : undefined, items, sub, auto };
  }
  errs.push(`${path}: expected a list, {axis, items, sub}, or 'auto'`);
  return null;
}

function statusesOf(v: unknown, errs: string[]): Record<string, StatusStyle> {
  const out: Record<string, StatusStyle> = { ...STATUSES };
  if (!v) return out;
  if (typeof v !== "object") {
    errs.push("statuses: expected a map of name -> {color, label}");
    return out;
  }
  for (const [name, d] of Object.entries(v as Record<string, any>)) {
    const color = d?.color ? PALETTE[d.color] ?? (String(d.color).startsWith("#") ? String(d.color) : undefined) : PALETTE.light;
    if (!color) errs.push(`statuses.${name}.color: '${d.color}' is not a palette name (${Object.keys(PALETTE).join(", ")}) or #hex`);
    out[name] = { ...(STATUSES[name] ?? {}), color: color ?? PALETTE.light, label: d?.label ? String(d.label) : name, dash: d?.dashed ? "5 3" : STATUSES[name]?.dash, dim: d?.dim ?? STATUSES[name]?.dim };
  }
  return out;
}

function mapOf(v: unknown, key: string, errs: string[], example: string): Record<string, string> | undefined {
  if (v === undefined) return undefined;
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    errs.push(`${key}: expected a map, e.g. ${example}`);
    return undefined;
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Array.isArray(x) ? x.join(" ") : String(x)]));
}

function legendEntriesOf(v: unknown, errs: string[]): LegendEntry[] {
  const out: LegendEntry[] = [];
  if (!Array.isArray(v)) return out;
  for (const [i, e] of v.entries()) {
    if (typeof e === "string") out.push({ swatch: "text", label: e });
    else if (e && typeof e === "object") {
      const [k, val] = Object.entries(e)[0] as [string, string];
      const sw = k === "focus" ? "focus" : k === "dashed" ? "dashed" : k === "edge" ? "edge" : "node";
      out.push({ swatch: sw, color: PALETTE[k] ?? undefined, label: String(val) });
    } else errs.push(`legend[${i}]: expected 'text' or {swatch: text}`);
  }
  return out;
}

const CHIPS = ["PK", "FK", "UQ", "NN"];
const FK_RE = /^\s*([\w.]+)\.(\w+)\s*->\s*([\w.]+)\.(\w+)\s*(?::\s*(.+))?$/;

function parseSchema(raw: any, common: Common & { legend: Record<string, string> }, errs: string[]): SchemaSpec {
  const tables = new Map<string, SchemaColumn[]>();
  if (!raw.tables || typeof raw.tables !== "object" || Array.isArray(raw.tables)) errs.push("tables: required; a map of table -> list of 'column type [PK] [FK] [UQ] [NN]'");
  else
    for (const [t, cols] of Object.entries(raw.tables as Record<string, unknown>)) {
      if (!Array.isArray(cols)) {
        errs.push(`tables.${t}: expected a list of 'column type [chips]' strings`);
        continue;
      }
      const joined: string[] = [];
      for (const c of cols.map(String)) {
        const prev = joined[joined.length - 1];
        if (prev !== undefined && (prev.match(/\(/g)?.length ?? 0) > (prev.match(/\)/g)?.length ?? 0)) joined[joined.length - 1] = `${prev},${c.trim()}`;
        else joined.push(c);
      }
      tables.set(
        t,
        joined.map((c, i) => {
          const parts = String(c).trim().split(/\s+/);
          const chips = parts.slice(2).map((x) => x.toUpperCase());
          for (const ch of chips) if (!CHIPS.includes(ch)) errs.push(`tables.${t}[${i}]: '${ch}' is not a chip (${CHIPS.join(", ")})`);
          if (parts.length < 2) errs.push(`tables.${t}[${i}]: '${c}' needs a name and a SQL type`);
          return { name: parts[0], type: parts[1] ?? "", chips };
        }),
      );
    }
  const fks: SchemaFk[] = [];
  for (const [i, f0] of (Array.isArray(raw.fks) ? raw.fks : []).entries()) {
    const f = f0 && typeof f0 === "object" ? Object.entries(f0).map(([k, v]) => `${k} : ${v}`)[0] : String(f0);
    const m = f.match(FK_RE);
    if (!m) {
      errs.push(`fks[${i}]: '${f}' should be 'table.column -> table.column : ON DELETE CASCADE'`);
      continue;
    }
    const fk = { from: m[1], fromCol: m[2], to: m[3], toCol: m[4], action: m[5]?.trim() };
    for (const [t, c] of [[fk.from, fk.fromCol], [fk.to, fk.toCol]])
      if (!tables.has(t)) errs.push(`fks[${i}]: no table '${t}'`);
      else if (!tables.get(t)!.some((x) => x.name === c)) errs.push(`fks[${i}]: table '${t}' has no column '${c}'`);
    fks.push(fk);
  }
  const indexes: Record<string, string[]> = {};
  if (raw.indexes && typeof raw.indexes === "object") for (const [t, v] of Object.entries(raw.indexes)) indexes[t] = (Array.isArray(v) ? v : [v]).map(String);
  const place = mapOf(raw.place, "place", errs, "{customers: at 0 0, orders: right-of customers 12, top}");
  return {
    ...common,
    type: "schema",
    tables,
    indexes,
    fks,
    place: place ?? {},
    exits: mapOf(raw.exits, "exits", errs, "{'orders>customers': left}") ?? {},
    focus: raw.focus === undefined ? [] : [raw.focus].flat().map(String),
    evidence: raw.evidence === undefined ? [] : [raw.evidence].flat().map(String),
    tags: raw.tags && typeof raw.tags === "object" ? Object.fromEntries(Object.entries(raw.tags).map(([k, v]) => [k, String(v)])) : {},
    legendEntries: legendEntriesOf(raw.legend, errs),
    notes: Array.isArray(raw.notes) ? raw.notes.map(String) : [],
  };
}

const BODY_EXAMPLE: Record<BodyType, string> = {
  sequence: "App->>API: GET /user",
  er: "Customer ||--o{ Order : places",
  gantt: "Build :b1, 2026-04-01, 10d",
  class: "Exporter <|.. CsvExporter",
  state: "Open --> Closed : resolve",
};

export function parseSpec(text: string): Spec {
  let raw: any;
  try {
    raw = parseYaml(text);
  } catch (e: any) {
    throw new SpecError([`YAML: ${e.message}`]);
  }
  if (!raw || typeof raw !== "object") throw new SpecError(["spec must be a YAML map"]);
  const errs: string[] = [];
  for (const k of Object.keys(raw)) if (!TOP_KEYS.includes(k)) errs.push(`${k}: unknown top-level key${suggest(k, TOP_KEYS)}`);
  if (!raw.title) errs.push("title: required; state the finding as a sentence");
  const type = raw.type ?? "grid";
  const legend: Record<string, string> = {};
  if (raw.legend && typeof raw.legend === "object" && !Array.isArray(raw.legend)) for (const [k, v] of Object.entries(raw.legend)) legend[k] = String(v);
  const statuses = statusesOf(raw.statuses, errs);
  const common = { title: String(raw.title ?? ""), subtitle: raw.subtitle ? String(raw.subtitle) : undefined, legend, statuses, bytes: new TextEncoder().encode(text).length };

  if (type === "schema") {
    const sp = parseSchema(raw, common, errs);
    if (errs.length) throw new SpecError(errs);
    return sp;
  }
  if ((BODY_TYPES as readonly string[]).includes(type)) {
    if (typeof raw.body !== "string" || !raw.body.trim()) errs.push(`body: required for type '${type}'; write the diagram as text, one statement per line, e.g. '${BODY_EXAMPLE[type as BodyType]}'`);
    const legendEntries = legendEntriesOf(raw.legend, errs);
    const focus = raw.focus === undefined ? [] : Array.isArray(raw.focus) ? raw.focus.map(String) : [String(raw.focus)];
    const notes = Array.isArray(raw.notes) ? raw.notes.map(String) : [];
    const evidence = raw.evidence === undefined ? [] : Array.isArray(raw.evidence) ? raw.evidence.map(String) : [String(raw.evidence)];
    for (const [i, e] of evidence.entries()) if (!/^[^.\s]+\.[^.\s]+$/.test(e)) errs.push(`evidence[${i}]: '${e}' should be 'Box.field', e.g. 'Article.status'`);
    const tags: Record<string, string> = {};
    if (raw.tags !== undefined) {
      if (raw.tags && typeof raw.tags === "object" && !Array.isArray(raw.tags)) for (const [k, v] of Object.entries(raw.tags)) tags[k] = String(v);
      else errs.push("tags: expected a map of box id -> short tag, e.g. {Article: aggregate root}");
    }
    if (evidence.length && type !== "er" && type !== "class")
      errs.push(`evidence: only er, class and schema have rows to tint; ${type === "sequence" ? "in a sequence, wrap the messages in 'focus <label>' … 'end'" : type === "gantt" ? "in a gantt, tag the task crit or link two tasks with 'a => b : label'" : "in a state diagram, list the states in 'focus'"}`);
    if (Object.keys(tags).length && type !== "er" && type !== "sequence") errs.push(`tags: only drawn for er, sequence and schema, not '${type}'`);
    const place = mapOf(raw.place, "place", errs, "{Author: at 0 0, Article: right-of Author 10, top}");
    const placed = (PLACED_BODY as readonly string[]).includes(type);
    if (raw.place !== undefined && !placed) errs.push(`place: '${type}' lays itself out; only er, class, state and schema boxes are placed`);
    if (raw.exits !== undefined && !placed) errs.push(`exits: '${type}' lays itself out; only er, class, state and schema edges take exits`);
    const exits = mapOf(raw.exits, "exits", errs, "{'Article>ArticleTag': bottom}") ?? {};
    if (errs.length) throw new SpecError(errs);
    return { ...common, type, body: String(raw.body), focus, legendEntries, notes, evidence, tags, place: place ?? {}, exits };
  }
  if (type !== "grid") throw new SpecError([`type: '${type}' is not supported yet (grid, schema, ${BODY_TYPES.join(", ")})`]);

  for (const k of ["body", "place", "exits", "evidence", "tags", "tables", "fks", "indexes"]) if (raw[k] !== undefined) errs.push(`${k}: not used by a grid; set 'type' if this is another kind of diagram`);
  if (raw.notes !== undefined && !Array.isArray(raw.notes)) errs.push("notes: expected a list of strings");
  const flow = raw.flow ?? "down";
  if (flow !== "down" && flow !== "right") errs.push("flow: 'down' or 'right'");
  const rows = axisOf(raw.rows, "rows", errs);
  const cols = axisOf(raw.cols, "cols", errs);
  const ranks = (flow === "down" ? rows : cols) ?? { items: [], sub: {}, auto: true };
  const lanes = flow === "down" ? cols : rows;
  const rankKey = flow === "down" ? "row" : "col";
  const laneKey = flow === "down" ? "col" : "row";
  if (!lanes || lanes.auto || !lanes.items.length) errs.push(`${laneKey}s: declare the lanes (the grouping axis) as a list; it cannot be 'auto'`);
  const fit = raw.fit ?? "equal";
  const pipsMax = Number(raw.pips_max ?? 3);

  const nodes: GridNode[] = [];
  const edges: GridEdge[] = [];
  const ids = new Set<string>();
  const nodesRaw = raw.nodes ?? {};
  if (typeof nodesRaw !== "object" || Array.isArray(nodesRaw)) errs.push("nodes: expected a map of id -> {title, ...}");
  let order = 0;
  for (const [id, v] of Object.entries(nodesRaw as Record<string, any>)) {
    const p = `nodes.${id}`;
    if (/[\s,:]/.test(id)) errs.push(`${p}: ids cannot contain spaces, commas or colons`);
    ids.add(id);
    const n = typeof v === "string" ? { title: v } : v ?? {};
    for (const k of Object.keys(n)) if (!NODE_KEYS.includes(k)) errs.push(`${p}.${k}: unknown key${suggest(k, NODE_KEYS)}`);
    const laneName = n[laneKey];
    const lane = lanes ? lanes.items.indexOf(String(laneName)) : -1;
    if (laneName === undefined && !n.band) errs.push(`${p}.${laneKey}: required (one of ${lanes?.items.join(", ")})`);
    else if (laneName !== undefined && lane < 0) errs.push(`${p}.${laneKey}: '${laneName}' is not in ${laneKey}s (${lanes?.items.join(", ")})`);
    let rank = -1;
    if (!ranks.auto) {
      const rn = n[rankKey];
      rank = ranks.items.indexOf(String(rn));
      if (rn === undefined) errs.push(`${p}.${rankKey}: required (one of ${ranks.items.join(", ")})`);
      else if (rank < 0) errs.push(`${p}.${rankKey}: '${rn}' is not in ${rankKey}s (${ranks.items.join(", ")})`);
    } else if (n[rankKey] !== undefined) errs.push(`${p}.${rankKey}: ${rankKey}s are 'auto' (ranked by edges); remove this or declare ${rankKey}s`);
    if (n.status && !statuses[n.status]) errs.push(`${p}.status: '${n.status}' is unknown; built in: ${Object.keys(STATUSES).join(", ")}, or declare it under statuses`);
    if (n.risk !== undefined && typeof n.risk !== "boolean") errs.push(`${p}.risk: 'true' or nothing; it draws a warning triangle. Put the sentence in 'note'`);
    const span = n.band ? (lanes?.items.length ?? 1) : Number(n.span ?? 1);
    const l0 = n.band ? 0 : Math.max(lane, 0);
    if (lanes && l0 + span > lanes.items.length) errs.push(`${p}.span: ${span} lanes from '${laneName}' runs past the last lane`);
    let chips: GridNode["chips"];
    if (n.chips !== undefined) {
      if (!Array.isArray(n.chips) || n.chips.length > 2) errs.push(`${p}.chips: expected [in, out]`);
      else chips = [n.chips[0] ?? undefined, n.chips[1] ?? undefined];
    }
    nodes.push({
      id,
      title: String(n.title ?? id),
      sub: n.sub !== undefined ? String(n.sub) : undefined,
      tag: n.tag !== undefined ? String(n.tag) : undefined,
      status: n.status,
      owner: n.owner === null ? "?" : n.owner !== undefined ? String(n.owner) : undefined,
      pips: n.pips !== undefined ? Number(n.pips) : undefined,
      badge: n.badge !== undefined ? String(n.badge) : undefined,
      chips,
      note: n.note !== undefined ? String(n.note) : undefined,
      risk: !!n.risk,
      lane: l0,
      rank,
      span,
      order: order++,
    });
    if (n.after !== undefined) {
      const list = Array.isArray(n.after) ? n.after : [n.after];
      for (const a of list) edges.push({ from: String(a), to: id, kind: "solid" });
    }
  }

  const edgesRaw = raw.edges ?? [];
  if (!Array.isArray(edgesRaw)) errs.push("edges: expected a list");
  else
    for (const [i, e] of edgesRaw.entries()) {
      const p = `edges[${i}]`;
      if (typeof e === "string") {
        const pe = parseEdgeString(e);
        if (!pe) {
          errs.push(`${p}: '${e}' is not 'A -> B', 'A ..> B' or 'A => B' (optional ': label' and '[status]')`);
          continue;
        }
        for (const f of pe.from) for (const t of pe.to) edges.push({ from: f, to: t, kind: pe.kind, label: pe.label, status: pe.status });
      } else if (e && typeof e === "object") {
        for (const k of Object.keys(e)) if (!EDGE_KEYS.includes(k)) errs.push(`${p}.${k}: unknown key${suggest(k, EDGE_KEYS)}`);
        edges.push({ from: String(e.from), to: String(e.to), kind: e.kind ?? "solid", label: e.label, status: e.status });
      } else errs.push(`${p}: expected a string or {from, to}`);
    }
  const pairs = new Set<string>();
  for (const [i, e] of edges.entries()) {
    const pair = `${e.from}>${e.to}`;
    if (pairs.has(pair)) e.id = `${pair}#${i}`;
    pairs.add(pair);
    for (const end of [e.from, e.to]) if (!ids.has(end)) errs.push(`edge ${e.from} -> ${e.to}: unknown node '${end}'`);
    if (e.status && !statuses[e.status]) errs.push(`edge ${e.from} -> ${e.to}: status '${e.status}' is unknown`);
    if (e.from === e.to) errs.push(`edge ${e.from} -> ${e.to}: self-loops are not supported`);
  }
  if (errs.length) throw new SpecError(errs);

  const spec: GridSpec = { ...common, type: "grid", flow, ranks, lanes: lanes!, fit, nodes, edges, focusNodes: new Set(), pipsMax, notes: (raw.notes ?? []).map(String) };
  if (ranks.auto) autoRank(spec);
  applyFocus(spec, raw.focus);
  return spec;
}

function autoRank(spec: GridSpec) {
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, GridEdge[]>();
  for (const e of spec.edges) incoming.set(e.to, [...(incoming.get(e.to) ?? []), e]);
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const rank = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!;
    if (visiting.has(id)) throw new SpecError([`edges: cycle through '${id}'; auto ranks need an acyclic graph (declare ${spec.flow === "down" ? "rows" : "cols"} instead)`]);
    visiting.add(id);
    let r = 0;
    for (const e of incoming.get(id) ?? []) r = Math.max(r, rank(e.from) + (e.kind === "dashed" ? 0 : 1));
    visiting.delete(id);
    memo.set(id, r);
    return r;
  };
  let max = 0;
  for (const n of spec.nodes) max = Math.max(max, (n.rank = rank(n.id)));
  spec.ranks.items = Array.from({ length: max + 1 }, (_, i) => String(i + 1));
  void byId;
}

function applyFocus(spec: GridSpec, focus: unknown) {
  if (focus === undefined) return;
  if (focus === "critical") {
    const { nodes, edges } = criticalPath(spec);
    nodes.forEach((n) => spec.focusNodes.add(n));
    for (const e of spec.edges) if (edges.has(`${e.from}>${e.to}`)) e.kind = "focus";
    return;
  }
  const list = Array.isArray(focus) ? focus.map(String) : [String(focus)];
  const bad = list.filter((id) => !spec.nodes.some((n) => n.id === id));
  if (bad.length) throw new SpecError([`focus: unknown node(s) ${bad.join(", ")}`]);
  list.forEach((id) => spec.focusNodes.add(id));
  for (const e of spec.edges) if (e.kind === "solid" && spec.focusNodes.has(e.from) && spec.focusNodes.has(e.to)) e.kind = "focus";
}

export function criticalPath(spec: GridSpec) {
  const rem = new Map(spec.nodes.map((n) => [n.id, n.status === "done" ? 0 : n.pips ?? 1]));
  const solid = spec.edges.filter((e) => e.kind !== "dashed");
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const e of solid) {
    preds.set(e.to, [...(preds.get(e.to) ?? []), e.from]);
    succs.set(e.from, [...(succs.get(e.from) ?? []), e.to]);
  }
  const head = new Map<string, number>();
  const tail = new Map<string, number>();
  const H = (i: string): number => head.get(i) ?? (head.set(i, rem.get(i)! + Math.max(0, ...(preds.get(i) ?? []).map(H))), head.get(i)!);
  const T = (i: string): number => tail.get(i) ?? (tail.set(i, rem.get(i)! + Math.max(0, ...(succs.get(i) ?? []).map(T))), tail.get(i)!);
  const total = Math.max(0, ...spec.nodes.map((n) => H(n.id)));
  const edges = new Set<string>();
  const nodes = new Set<string>();
  for (const e of solid)
    if (H(e.from) + T(e.to) === total && rem.get(e.from)! > 0) {
      edges.add(`${e.from}>${e.to}`);
      nodes.add(e.from);
      if (rem.get(e.to)! > 0) nodes.add(e.to);
    }
  return { nodes, edges, total };
}
