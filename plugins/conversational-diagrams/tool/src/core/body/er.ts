import { elsewhere, linesOf, Problems, unquote } from "./lines.ts";

export type Cardinality = "1" | "0..1" | "1..*" | "N";
export interface ErAttr {
  type: string;
  name: string;
  keys: string[];
  line: number;
}
export interface Entity {
  name: string;
  alias?: string;
  attributes: ErAttr[];
  line: number;
}
export interface Relationship {
  from: string;
  to: string;
  fromCard: Cardinality;
  toCard: Cardinality;
  identifying: boolean;
  label: string;
  line: number;
}

const LEFT: Record<string, Cardinality> = { "||": "1", "|o": "0..1", "}o": "N", "}|": "1..*" };
const RIGHT: Record<string, Cardinality> = { "||": "1", "o|": "0..1", "o{": "N", "|{": "1..*" };
const NAME = String.raw`"[^"]+"|[\w][\w.\-]*?`;
const REL = new RegExp(String.raw`^(${NAME})\s*(\|\||\|o|\}o|\}\|)(--|\.\.)(\|\||o\||o\{|\|\{)\s*(${NAME})\s*(?::\s*(.*))?$`);
const ENTITY = new RegExp(String.raw`^(${NAME})\s*(?:\[\s*("[^"]*"|[^\]]*)\s*\])?\s*(\{)?\s*(\})?$`);
const ATTR = /^([^\s"]+(?:\([^)]*\))?(?:\[\])?)\s+([^\s,"]+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s+"[^"]*")?$/;

export function parseEr(body: string): { entities: Entity[]; relationships: Relationship[] } {
  const p = new Problems();
  const entities = new Map<string, Entity>();
  const relationships: Relationship[] = [];
  const entity = (name: string, line: number) => {
    if (!entities.has(name)) entities.set(name, { name, attributes: [], line });
    return entities.get(name)!;
  };
  let open: Entity | undefined;
  let openLine = { n: 0, text: "" };
  for (const l of linesOf(body)) {
    if (open) {
      if (l.text === "}") {
        open = undefined;
        continue;
      }
      const a = l.text.match(ATTR);
      if (!a) p.add(l, "expected 'type name [PK|FK|UK]', e.g. 'uuid author_id FK', or '}' to close the entity");
      else open.attributes.push({ type: a[1], name: a[2], keys: a[3]?.split(/\s*,\s*/) ?? [], line: l.n });
      continue;
    }
    const r = l.text.match(REL);
    if (r) {
      const [from, to] = [unquote(r[1]), unquote(r[5])];
      entity(from, l.n);
      entity(to, l.n);
      relationships.push({ from, to, fromCard: LEFT[r[2]], toCard: RIGHT[r[4]], identifying: r[3] === "--", label: unquote((r[6] ?? "").trim()), line: l.n });
      continue;
    }
    const e = l.text.match(ENTITY);
    if (!e) {
      p.add(l, elsewhere(l.text) ?? "expected a relationship ('A ||--o{ B : label'; ends are || |o }o }| on the left, || o| o{ |{ on the right) or an entity ('Name {')");
      continue;
    }
    const en = entity(unquote(e[1]), l.n);
    en.line = l.n;
    if (e[2]) en.alias = unquote(e[2]);
    if (e[3] && !e[4]) [open, openLine] = [en, l];
  }
  if (open) p.add(openLine, "this entity is never closed; add '}'");
  p.done();
  return { entities: [...entities.values()], relationships };
}
