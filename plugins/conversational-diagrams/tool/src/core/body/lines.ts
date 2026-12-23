import { SpecError } from "../spec.ts";

export interface Line {
  n: number;
  text: string;
}

const HEADER = /^(sequenceDiagram|erDiagram|gantt|classDiagram(-v2)?|stateDiagram(-v2)?)$/;

export function linesOf(body: string): Line[] {
  const out = body
    .split("\n")
    .map((t, i) => ({ n: i + 1, text: t.replace(/(^|\s)%%.*$/, "").trim() }))
    .filter((l) => l.text);
  return out.length && HEADER.test(out[0].text) ? out.slice(1) : out;
}

export class Problems {
  readonly list: string[] = [];
  add(l: Line, why: string) {
    this.list.push(`body line ${l.n}: '${l.text}': ${why}`);
  }
  done() {
    if (this.list.length) throw new SpecError(this.list);
  }
}

export function elsewhere(text: string): string | undefined {
  const w = text.match(/^(\w+)/)?.[1];
  switch (w) {
    case "direction":
      return "layout comes from the spec, not the body; remove this line";
    case "title":
    case "accTitle":
    case "accDescr":
      return "use the spec's own title and subtitle fields";
    case "note":
      return "put notes in the spec's 'notes' list";
    case "namespace":
    case "box":
      return "groups are not drawn; remove this line and the one that closes it";
    case "click":
    case "link":
    case "callback":
      return "links are not drawn; remove this line";
    case "classDef":
    case "style":
    case "linkStyle":
      return "colors come from 'focus' and the theme; remove this line";
  }
}

export const unquote = (s: string) => s.replace(/^"(.*)"$/, "$1");
