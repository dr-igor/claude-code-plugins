import { isMap, isPair, isScalar, isSeq, LineCounter, parseDocument, type Document, type Node, type Pair } from "yaml";
import { parseEdgeString } from "../src/core/spec.ts";

export type Path = (string | number)[];
export interface Range {
  from: number;
  to: number;
}
export type Ref = { kind: "line"; n: number } | { kind: "node"; id: string } | { kind: "edge"; from: string; to: string };

export class SpecMap {
  readonly doc: Document;
  readonly lines = new LineCounter();
  readonly text: string;

  constructor(text: string) {
    this.text = text;
    this.doc = parseDocument(text, { lineCounter: this.lines, keepSourceTokens: false });
  }

  get type(): string {
    const t = this.doc.get("type");
    return typeof t === "string" ? t : "grid";
  }

  range(path: Path): Range | null {
    let cur: unknown = this.doc.contents;
    let out: Range | null = null;
    for (const p of path) {
      if (isMap(cur)) {
        const pair: Pair | undefined = cur.items.find((i) => isScalar(i.key) && String(i.key.value) === String(p));
        if (!pair) return out;
        out = span(pair.key as Node) ?? out;
        cur = pair.value;
      } else if (isSeq(cur) && typeof p === "number") {
        const item = cur.items[p] as Node | undefined;
        if (!item) return out;
        out = span(isPair(item) ? (item.key as Node) : item) ?? out;
        cur = item;
      } else return out;
    }
    return out;
  }

  pathAt(pos: number): Path {
    const walk = (n: unknown): Path => {
      if (isMap(n))
        for (const it of n.items) {
          const k = it.key as Node;
          const v = it.value as Node | null;
          const from = k?.range?.[0] ?? 0;
          const to = Math.max(v?.range?.[1] ?? 0, k?.range?.[1] ?? 0);
          if (pos >= from && pos <= to) return [isScalar(k) ? String(k.value) : "", ...(v ? walk(v) : [])];
        }
      if (isSeq(n))
        for (const [i, it] of n.items.entries()) {
          const r = (it as Node)?.range;
          if (r && pos >= r[0] && pos <= r[1]) return [i, ...walk(it)];
        }
      return [];
    };
    return walk(this.doc.contents);
  }

  lineOf(pos: number): number {
    return this.lines.linePos(pos).line;
  }
  lineRange(line: number): Range {
    const from = this.lines.lineStarts[line - 1] ?? 0;
    const end = this.text.indexOf("\n", from);
    const to = end < 0 ? this.text.length : end;
    const lead = this.text.slice(from, to).match(/^\s*/)![0].length;
    return { from: Math.min(from + lead, to), to };
  }

  private bodyLine(n: number): Range | null {
    const r = this.range(["body"]);
    return r && this.lineRange(this.lineOf(r.from) + n);
  }

  problem(msg: string): Range | null {
    const yaml = msg.match(/^YAML: [\s\S]*? at line (\d+), column (\d+)/);
    if (yaml) return this.lineRange(Math.min(+yaml[1], this.lines.lineStarts.length || 1));
    const line = msg.match(/^body line (\d+):/);
    if (line) return this.bodyLine(+line[1]);
    const edge = msg.match(/^edge (\S+) -> (\S+):/);
    if (edge) return this.element({ kind: "edge", from: edge[1], to: edge[2] });
    const quoted = msg.match(/^(place|focus|exits|evidence): '([^']+)'/);
    if (quoted) return this.range([quoted[1], quoted[2]]);
    const path = msg.match(/^([\w.>\-]+(?:\[\d+\])?(?:\.[\w]+)?):/)?.[1];
    if (!path) return null;
    const m = path.match(/^(\w+)(?:\.(.+?))?(?:\[(\d+)\])?(?:\.(\w+))?$/);
    if (!m) return null;
    const idx = m[3] === undefined ? [] : [Number(m[3])];
    const whole = m[2] === undefined ? [m[1], ...idx] : [m[1], m[2] + (m[4] && !idx.length ? "." + m[4] : ""), ...idx];
    if (m[2] !== undefined && this.doc.hasIn(whole)) return this.range(whole);
    return this.range([m[1], ...(m[2]?.split(".") ?? []), ...idx, ...(m[4] ? [m[4]] : [])]);
  }

  element(ref: Ref): Range | null {
    if (ref.kind === "line") return this.bodyLine(ref.n);
    return this.type === "schema" ? this.schemaElement(ref) : this.gridElement(ref);
  }

  private gridElement(ref: Exclude<Ref, { kind: "line" }>): Range | null {
    if (ref.kind === "node") return this.range(["nodes", ref.id]);
    const edges = this.doc.get("edges");
    if (isSeq(edges))
      for (const [i, it] of edges.items.entries()) {
        const v = isScalar(it) ? parseEdgeString(String(it.value)) : isMap(it) ? { from: [String(it.get("from"))], to: [String(it.get("to"))] } : null;
        if (v?.from.includes(ref.from) && v.to.includes(ref.to)) return this.range(["edges", i]);
      }
    return this.range(["nodes", ref.to, "after"]);
  }

  private schemaElement(ref: Exclude<Ref, { kind: "line" }>): Range | null {
    if (ref.kind === "node") return this.range(["tables", ref.id]);
    const fks = this.doc.get("fks");
    if (!isSeq(fks)) return null;
    for (const [i] of fks.items.entries()) {
      const r = this.range(["fks", i]);
      const s = r && this.text.slice(r.from, this.lineRange(this.lineOf(r.from)).to);
      const m = s?.match(/([\w.]+)\.\w+\s*->\s*([\w.]+)\.\w+/);
      if (m?.[1] === ref.from && m[2] === ref.to) return r;
    }
    return null;
  }
}

function span(n: Node | null | undefined): Range | null {
  return n?.range ? { from: n.range[0], to: n.range[1] } : null;
}

export function refOf(a: { line?: string | null; node?: string | null; edge?: string | null }): Ref | null {
  if (a.line) return { kind: "line", n: Number(a.line) };
  if (a.node) return { kind: "node", id: a.node };
  const m = a.edge?.match(/^(.+?)>(.+)$/);
  return m ? { kind: "edge", from: m[1], to: m[2] } : null;
}
