import { elsewhere, linesOf, Problems, unquote, type Line } from "./lines.ts";

export interface Member {
  visibility: string;
  name: string;
  parameters?: string;
  returnType?: string;
  classifier: string;
  line: number;
}
export interface ClassDef {
  id: string;
  label: string;
  type: string;
  annotation?: string;
  attributes: Member[];
  methods: Member[];
  line: number;
}
export type RelType = "none" | "extension" | "composition" | "aggregation" | "dependency" | "lollipop";
export interface Relation {
  start: { id: string; type: RelType; multiplicity?: string };
  end: { id: string; type: RelType; multiplicity?: string };
  dotted: boolean;
  label: string;
  line: number;
}

const ID = String.raw`\x60[^\x60]+\x60|[A-Za-z_][\w.\-]*?`;
const GEN = String.raw`(?:~([^~]+)~)?`;
const ENDS: Record<string, RelType> = { "<|": "extension", "|>": "extension", "*": "composition", o: "aggregation", "<": "dependency", ">": "dependency", "()": "lollipop" };
const REL = new RegExp(String.raw`^(${ID})${GEN}\s*(?:"([^"]*)"\s*)?((?:(?<=[\s"])o)|<\||\*|<|\(\))?(--|\.\.)(\|>|\*|>|\(\)|o(?=[\s"]))?\s*(?:"([^"]*)"\s*)?(${ID})${GEN}\s*(?::\s*(.*))?$`);
const CLASS = new RegExp(String.raw`^class\s+(${ID})${GEN}\s*(?:\[\s*"([^"]*)"\s*\])?\s*(?:<<\s*([^>]+?)\s*>>)?\s*(\{)?\s*(\})?$`);
const bare = (s: string) => s.replace(/`/g, "");
const generics = (s: string) => {
  let out = s;
  for (let prev = ""; prev !== out; ) [prev, out] = [out, out.replace(/~([^~]*)~/, "<$1>")];
  return out;
};

function member(l: Line, text: string): { method: boolean; m: Member } {
  let t = text.trim();
  const visibility = /^[+\-#~]/.test(t) ? t[0] : "";
  if (visibility) t = t.slice(1).trim();
  const f = t.match(/^([^(]*)\((.*)\)\s*([*$])?\s*(.*?)\s*([*$])?$/);
  if (f)
    return {
      method: true,
      m: { visibility, name: generics(f[1].trim()), parameters: generics(f[2].trim()), returnType: generics(f[4].replace(/^:\s*/, "")), classifier: f[3] ?? f[5] ?? "", line: l.n },
    };
  const c = t.match(/^(.*?)\s*([*$])$/);
  return { method: false, m: { visibility, name: generics(c ? c[1] : t), classifier: c?.[2] ?? "", line: l.n } };
}

export function parseClass(body: string): { classes: ClassDef[]; relations: Relation[] } {
  const p = new Problems();
  const classes = new Map<string, ClassDef>();
  const relations: Relation[] = [];
  const cls = (id0: string, line: number, type?: string) => {
    const id = bare(id0);
    if (!classes.has(id)) classes.set(id, { id, label: id, type: "", attributes: [], methods: [], line });
    const c = classes.get(id)!;
    if (type) c.type = type;
    return c;
  };
  const addMember = (c: ClassDef, l: Line, text: string) => {
    const { method, m } = member(l, text);
    (method ? c.methods : c.attributes).push(m);
  };
  let open: ClassDef | undefined;
  let openLine: Line = { n: 0, text: "" };
  for (const l of linesOf(body)) {
    if (open) {
      const a = l.text.match(/^<<\s*(.+?)\s*>>$/);
      if (l.text === "}") open = undefined;
      else if (a) open.annotation ??= a[1];
      else addMember(open, l, l.text);
      continue;
    }
    const d = l.text.match(CLASS);
    if (d) {
      const c = cls(d[1], l.n, d[2]);
      c.line = l.n;
      if (d[3]) c.label = d[3];
      if (d[4]) c.annotation ??= d[4];
      if (d[5] && !d[6]) [open, openLine] = [c, l];
      continue;
    }
    const an = l.text.match(new RegExp(String.raw`^<<\s*(.+?)\s*>>\s*(${ID})$`));
    if (an) {
      cls(an[2], l.n).annotation ??= an[1];
      continue;
    }
    const r = l.text.match(REL);
    if (r) {
      const [a, b] = [cls(r[1], l.n, r[2]), cls(r[8], l.n, r[9])];
      relations.push({
        start: { id: a.id, type: r[4] ? ENDS[r[4]] : "none", multiplicity: r[3] || undefined },
        end: { id: b.id, type: r[6] ? ENDS[r[6]] : "none", multiplicity: r[7] || undefined },
        dotted: r[5] === "..",
        label: unquote((r[10] ?? "").trim()),
        line: l.n,
      });
      continue;
    }
    const m = l.text.match(new RegExp(String.raw`^(${ID})\s*:\s*(.+)$`));
    if (m) {
      addMember(cls(m[1], l.n), l, m[2]);
      continue;
    }
    p.add(l, elsewhere(l.text) ?? "expected a class ('class Name {'), a member ('Name : +field') or a relation ('A <|-- B : label'; lines -- or .., ends <| * o < and |> * o >)");
  }
  if (open) p.add(openLine, "this class is never closed; add '}'");
  p.done();
  return { classes: [...classes.values()], relations };
}
