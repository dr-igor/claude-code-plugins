import { elsewhere, linesOf, Problems } from "./lines.ts";

export type StateKind = "state" | "start" | "end" | "choice" | "fork";
export interface StateDef {
  id: string;
  title: string;
  kind: StateKind;
  detail: string[];
  line: number;
}
export interface Transition {
  from: string;
  to: string;
  label: string;
  line: number;
}
export const START = "start";
export const END = "end";

const ID = String.raw`[\w][\w.\-]*?`;
const TRANS = new RegExp(String.raw`^(\[\*\]|${ID})\s*-->\s*(\[\*\]|${ID})\s*(?::\s*(.*))?$`);

export function parseState(body: string): { states: StateDef[]; transitions: Transition[] } {
  const p = new Problems();
  const states = new Map<string, StateDef>();
  const transitions: Transition[] = [];
  const state = (id: string, line: number, kind: StateKind = "state") => {
    if (!states.has(id)) states.set(id, { id, title: kind === "state" ? id : "", kind, detail: [], line });
    return states.get(id)!;
  };
  for (const l of linesOf(body)) {
    const t = l.text.match(TRANS);
    if (t) {
      const ids = [t[1], t[2]];
      const clash = ids.find((x) => x === START || x === END);
      if (clash) {
        p.add(l, `'${clash}' is the name of the [*] dot; write [*] for the dot, or give this state another name`);
        continue;
      }
      const from = t[1] === "[*]" ? state(START, l.n, "start") : state(t[1], l.n);
      const to = t[2] === "[*]" ? state(END, l.n, "end") : state(t[2], l.n);
      transitions.push({ from: from.id, to: to.id, label: (t[3] ?? "").trim(), line: l.n });
      continue;
    }
    const as = l.text.match(new RegExp(String.raw`^state\s+"([^"]+)"\s+as\s+(${ID})$`));
    if (as) {
      const s = state(as[2], l.n);
      s.title = as[1];
      s.line = l.n;
      continue;
    }
    const pseudo = l.text.match(new RegExp(String.raw`^state\s+(${ID})\s*<<\s*(choice|fork|join)\s*>>$`));
    if (pseudo) {
      const s = state(pseudo[1], l.n);
      s.kind = pseudo[2] === "choice" ? "choice" : "fork";
      s.title = "";
      s.line = l.n;
      continue;
    }
    if (/^state\b.*\{$/.test(l.text) || l.text === "}" || l.text === "--") {
      p.add(l, "nested states are not drawn; list the inner states at the top level, or give them their own diagram");
      continue;
    }
    const d = l.text.match(new RegExp(String.raw`^(?:state\s+)?(${ID})(?:\s*:\s*(.+))?$`));
    if (d) {
      const s = state(d[1], l.n);
      if (d[2]) s.detail.push(d[2].trim());
      else s.line = l.n;
      continue;
    }
    p.add(l, elsewhere(l.text) ?? "expected a transition ('A --> B : event', with [*] for the start or end dot), a detail ('A : text') or 'state \"Long name\" as A'");
  }
  p.done();
  return { states: [...states.values()], transitions };
}
