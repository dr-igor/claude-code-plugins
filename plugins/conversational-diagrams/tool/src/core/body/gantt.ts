import { parseEdgeString, type EdgeKind } from "../spec.ts";
import { elsewhere, linesOf, Problems, type Line } from "./lines.ts";

export interface Task {
  id: string;
  name: string;
  done: boolean;
  active: boolean;
  crit: boolean;
  milestone: boolean;
  start: number;
  end: number;
  line: number;
}
export interface Section {
  name: string;
  tasks: Task[];
  line: number;
}
export interface Link {
  from: string;
  to: string;
  kind: EdgeKind;
  label?: string;
  line: number;
}
export interface GanttBody {
  sections: Section[];
  links: Link[];
  today?: number;
  weekendsOff: boolean;
  warnings: string[];
}

const TAGS = ["done", "active", "crit", "milestone"] as const;
const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const UNIT: Record<string, number> = { m: 60_000, h: HOUR, d: DAY, w: 7 * DAY };
const DUR = /^(\d+(?:\.\d+)?)(m|h|d|w)$/;

function date(s: string): number | undefined {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/);
  if (!m) return undefined;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  return new Date(t).getUTCDate() === +m[3] && +m[2] <= 12 ? t : undefined;
}

export function parseGantt(body: string): GanttBody {
  const p = new Problems();
  const out: GanttBody = { sections: [], links: [], weekendsOff: false, warnings: [] };
  const off = new Set<number>();
  type Raw = Task & { from?: string; until: string; l: Line };
  const raws = new Map<string, Raw>();
  const links: { l: Line; e: NonNullable<ReturnType<typeof parseEdgeString>> }[] = [];
  let prev: string | undefined;
  for (const l of linesOf(body)) {
    const t = l.text;
    const sec = t.match(/^section\s+(.+)$/);
    if (sec) {
      out.sections.push({ name: sec[1], tasks: [], line: l.n });
      continue;
    }
    if (/^(axisFormat|tickInterval|todayMarker|topAxis|weekday)\b/.test(t)) {
      out.warnings.push(`body line ${l.n}: '${t}' has no effect; the axis comes from the dates, so remove it`);
      continue;
    }
    if (/^dateFormat\b/.test(t)) {
      if (!/^dateFormat\s+YYYY-MM-DD( HH:mm)?$/.test(t)) p.add(l, "dates are always YYYY-MM-DD, with an optional HH:mm; rewrite them and remove this line");
      continue;
    }
    if (/^inclusiveEndDates\b/.test(t)) {
      p.add(l, "a bar ends at the start of its end date; add one day to end dates that should be included");
      continue;
    }
    const ex = t.match(/^excludes\s+(.+)$/);
    if (ex) {
      for (const w of ex[1].split(/[\s,]+/)) {
        if (w === "weekends") out.weekendsOff = true;
        else if (date(w) !== undefined) off.add(date(w)!);
        else p.add(l, `'${w}' is not 'weekends' or a YYYY-MM-DD date`);
      }
      continue;
    }
    const today = t.match(/^today\s+(.+)$/);
    if (today) {
      out.today = date(today[1]);
      if (out.today === undefined) p.add(l, "expected 'today YYYY-MM-DD'");
      continue;
    }
    const e = /^[\w,\s-]+?(->|\.\.>|=>)\s*[\w-]+(\s*,\s*[\w-]+)*\s*(:|$)/.test(t) ? parseEdgeString(t) : null;
    if (e && [...e.from, ...e.to].every((x) => /^[\w-]+$/.test(x))) {
      links.push({ l, e });
      continue;
    }
    const task = t.match(/^(.*?\S)\s*:\s*(.+)$/);
    if (!task) {
      p.add(l, elsewhere(t) ?? "expected 'section Name', a task ('Name :done, id, 2026-04-01, 10d'; tags done, active, crit, milestone) or a link between task ids ('a -> b : label')");
      continue;
    }
    const cut = t.search(/:(?!\d{2}\b)/);
    const name = t.slice(0, cut).trim();
    const f = t.slice(cut + 1).split(",").map((x) => x.trim()).filter(Boolean);
    const tags = new Set<string>();
    while (f.length && (TAGS as readonly string[]).includes(f[0])) tags.add(f.shift()!);
    const bad = !name ? "a task needs a name before ':'" : f.length < 1 ? "a task needs an end date or a duration" : f.length > 3 ? "expected at most 'tags, id, start, end'" : undefined;
    if (bad) {
      p.add(l, bad);
      continue;
    }
    const until = f.pop()!;
    const from = f.pop();
    const id = f.pop() ?? `task${raws.size + 1}`;
    if (raws.has(id)) p.add(l, `the id '${id}' is already used on line ${raws.get(id)!.line}`);
    if (from === undefined && !prev) p.add(l, "the first task needs a start date");
    const raw: Raw = { id, name, done: tags.has("done"), active: tags.has("active"), crit: tags.has("crit"), milestone: tags.has("milestone"), start: 0, end: 0, line: l.n, from: from ?? `after ${prev}`, until, l };
    raws.set(id, raw);
    prev = id;
    if (!out.sections.length) out.sections.push({ name: "", tasks: [], line: l.n });
    out.sections.at(-1)!.tasks.push(raw);
    if (from !== undefined) for (const a of after(from) ?? []) out.links.push({ from: a, to: id, kind: "solid", line: l.n });
  }

  const isOff = (t: number) => {
    const d = Math.floor(t / DAY) * DAY;
    return off.has(d) || (out.weekendsOff && [0, 6].includes(new Date(d).getUTCDay()));
  };
  const span = (start: number, ms: number) => {
    let t = start;
    let left = ms;
    for (let guard = 0; left > 0 && guard < 20_000; guard++) {
      const next = (Math.floor(t / DAY) + 1) * DAY;
      if (!isOff(t)) {
        const use = Math.min(left, next - t);
        left -= use;
        if (left === 0) return t + use;
      }
      t = next;
    }
    return t;
  };
  const state = new Map<string, "doing" | "done">();
  const solve = (id: string): boolean => {
    const r = raws.get(id)!;
    if (state.get(id) === "done") return true;
    if (state.get(id) === "doing") {
      p.add(r.l, "its dates depend on themselves through 'after'; give one task a date");
      return false;
    }
    state.set(id, "doing");
    const refs = after(r.from!);
    if (refs) {
      const missing = refs.find((x) => !raws.has(x));
      if (missing) p.add(r.l, `'after ${missing}': no task has that id (ids: ${[...raws.keys()].join(", ")})`);
      if (missing || !refs.every(solve)) return false;
      r.start = Math.max(...refs.map((x) => raws.get(x)!.end));
      while (!r.milestone && isOff(r.start)) r.start = (Math.floor(r.start / DAY) + 1) * DAY;
    } else {
      const d = date(r.from!);
      if (d === undefined) p.add(r.l, `start '${r.from}' is not a YYYY-MM-DD date or 'after <id>'`);
      r.start = d ?? 0;
    }
    const dur = r.until.match(DUR);
    const d = date(r.until);
    if (!dur && d === undefined) p.add(r.l, `end '${r.until}' is not a YYYY-MM-DD date or a duration such as 10d, 2w or 6h`);
    r.end = dur ? span(r.start, Number(dur[1]) * UNIT[dur[2]]) : (d ?? r.start);
    if (r.end < r.start) p.add(r.l, "it ends before it starts");
    state.set(id, "done");
    return true;
  };
  for (const id of raws.keys()) if (!solve(id)) break;
  if (!raws.size && !p.list.length) p.add({ n: 1, text: body.split("\n")[0].trim() }, "no tasks; add one, e.g. 'Build :b1, 2026-04-01, 10d'");
  for (const { l, e } of links)
    for (const from of e.from)
      for (const to of e.to) {
        const missing = [from, to].find((x) => !raws.has(x));
        if (missing) p.add(l, `no task has the id '${missing}' (ids: ${[...raws.keys()].join(", ")})`);
        out.links = out.links.filter((k) => k.from !== from || k.to !== to);
        out.links.push({ from, to, kind: e.kind, label: e.label, line: l.n });
      }
  p.done();
  for (const k of out.links) {
    const [a, b] = [raws.get(k.from)!, raws.get(k.to)!];
    if (b.end < a.end) out.warnings.push(`body line ${k.line}: '${b.name}' ends before '${a.name}' does, but the link says it needs it; move one of the dates or drop the link`);
  }
  return out;
}

const after = (s: string): string[] | undefined => (/^after\s+\S/.test(s) ? s.slice(5).trim().split(/\s+/) : undefined);
