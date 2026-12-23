import { elsewhere, linesOf, Problems, type Line } from "./lines.ts";

export interface Participant {
  id: string;
  label: string;
  actor: boolean;
  line: number;
}
export type MessageKind = "call" | "return" | "async" | "lost";
export interface Message {
  t: "message";
  from: string;
  to: string;
  kind: MessageKind;
  text: string;
  activate: boolean;
  deactivate: boolean;
  line: number;
}
export interface Note {
  t: "note";
  side: "over" | "left" | "right";
  of: string[];
  text: string;
  line: number;
}
export interface Region {
  guard: string;
  items: Item[];
  line: number;
}
export interface Block {
  t: "block";
  op: string;
  regions: Region[];
  line: number;
}
export interface Bar {
  t: "bar";
  id: string;
  on: boolean;
  line: number;
}
export type Item = Message | Note | Block | Bar;

const NEXT: Record<string, string> = { else: "alt", and: "par", option: "critical" };
const OPS = ["alt", "opt", "loop", "par", "critical", "break", "focus"];
const ARROWS: Record<string, MessageKind> = { "->>": "call", "->": "call", "-->>": "return", "-->": "return", "-)": "async", "--)": "async", "-x": "lost", "--x": "lost" };
const MSG = /^(.+?)\s*(--?>>|--?>|--?\)|--?x(?=\s*[+\-]?\s*\S))\s*([+\-])?\s*([^:]+?)\s*:\s*(.*)$/;

export function parseSequence(body: string): { participants: Participant[]; items: Item[]; numbered: boolean } {
  const p = new Problems();
  const people = new Map<string, Participant>();
  const items: Item[] = [];
  let numbered = false;
  const stack: { block: Block; line: Line }[] = [];
  const here = () => (stack.length ? stack[stack.length - 1].block.regions.at(-1)!.items : items);
  const person = (id: string, line: number) => {
    if (!people.has(id)) people.set(id, { id, label: id, actor: false, line });
    return id;
  };
  for (const l of linesOf(body)) {
    const t = l.text;
    const d = t.match(/^(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/);
    if (d) {
      const w = people.get(person(d[2], l.n))!;
      w.label = (d[3] ?? d[2]).replace(/<br\s*\/?>/g, " ");
      w.actor = d[1] === "actor";
      w.line = l.n;
      continue;
    }
    if (/^autonumber\b/.test(t)) {
      numbered = true;
      continue;
    }
    if (t === "end") {
      if (!stack.length) p.add(l, "nothing is open here; remove this 'end'");
      else stack.pop();
      continue;
    }
    const op = t.match(/^(\w+)(?:\s+(.*))?$/);
    if (op && OPS.includes(op[1])) {
      const block: Block = { t: "block", op: op[1], regions: [{ guard: op[2] ?? "", items: [], line: l.n }], line: l.n };
      here().push(block);
      stack.push({ block, line: l });
      continue;
    }
    if (op && NEXT[op[1]]) {
      const top = stack.at(-1)?.block;
      if (top?.op !== NEXT[op[1]]) p.add(l, `'${op[1]}' only continues an open '${NEXT[op[1]]}' block`);
      else top.regions.push({ guard: op[2] ?? "", items: [], line: l.n });
      continue;
    }
    if (/^rect\b/.test(t)) {
      p.add(l, "shaded regions are not drawn; to mark the finding use 'focus <label>' … 'end', which brackets the messages in the accent color");
      continue;
    }
    const act = t.match(/^(activate|deactivate)\s+(.+)$/);
    if (act) {
      here().push({ t: "bar", id: person(act[2], l.n), on: act[1] === "activate", line: l.n });
      continue;
    }
    const n = t.match(/^note\s+(over|left of|right of)\s+([^:]+):\s*(.+)$/i);
    if (n) {
      const of = n[2].split(",").map((x) => person(x.trim(), l.n));
      here().push({ t: "note", side: n[1].toLowerCase().split(" ")[0] as Note["side"], of, text: n[3].replace(/<br\s*\/?>/g, " "), line: l.n });
      continue;
    }
    const m = t.match(MSG);
    if (m && !/<<?-/.test(m[1])) {
      here().push({
        t: "message",
        from: person(m[1], l.n),
        to: person(m[4], l.n),
        kind: ARROWS[m[2]],
        text: m[5].replace(/<br\s*\/?>/g, " ").trim(),
        activate: m[3] === "+",
        deactivate: m[3] === "-",
        line: l.n,
      });
      continue;
    }
    p.add(l, elsewhere(t) ?? "expected a message ('A->>B: text' call, 'A-->>B: text' return, 'A-)B: text' async, 'A-xB: text' lost), 'participant X as Name', 'Note over A,B: text', or a block (alt, opt, loop, par, critical, break, focus … end)");
  }
  for (const s of stack) p.add(s.line, `this '${s.block.op}' block is never closed; add 'end'`);
  p.done();
  return { participants: [...people.values()], items, numbered };
}
