import { SpecError, type BodySpec } from "./spec.ts";
import { DAY, parseGantt, type Link, type Task } from "./body/gantt.ts";
import { C, MONO, PALETTE } from "./theme.ts";
import { esc, f1, textWidth } from "./text.ts";
import { compose, type Item } from "./frame.ts";
import { pathD, type XY } from "./grid/path.ts";

const PLOT = 760;
const ROW = 32;
const BAR = 18;
const EYEBROW = 26;
const PHASE_GAP = 10;
const AXIS = 44;
const EDGE = "#46505f";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const txt = (x: number, y: number, s: string, fill: string, size: number, o: { anchor?: string; weight?: number; mono?: boolean; spacing?: number } = {}) =>
  `<text x="${f1(x)}" y="${f1(y)}" fill="${fill}" font-size="${size}"${o.mono ? ` font-family="${esc(MONO)}"` : ""}${o.weight ? ` font-weight="${o.weight}"` : ""}${o.spacing ? ` letter-spacing="${o.spacing}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""}>${esc(s)}</text>`;

interface Tick {
  t: number;
  label: string;
}
function axis(t0: number, t1: number): { major: Tick[]; minor: Tick[] } {
  const days = (t1 - t0) / DAY;
  const every = (start: number, step: number, label: (d: Date) => string) => {
    const out: Tick[] = [];
    for (let t = start; t < t1; t += step) if (t >= t0) out.push({ t, label: label(new Date(t)) });
    return out;
  };
  const months = (step: number, label: (d: Date) => string) => {
    const out: Tick[] = [];
    const d = new Date(t0);
    for (let k = 0; ; k++) {
      const t = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / step) * step + k * step, 1);
      if (t >= t1) return out;
      if (t >= t0) out.push({ t, label: label(new Date(t)) });
      else if (k === 0 && step !== 3) out.push({ t: t0, label: label(new Date(t0)) });
    }
  };
  const day0 = Math.floor(t0 / DAY) * DAY;
  const month = (d: Date) => MONTHS[d.getUTCMonth()];
  const year = (d: Date) => String(d.getUTCFullYear());
  if (days <= 3) {
    const step = [5, 10, 15, 30, 60, 120, 180, 360].find((x) => (days * 1440) / x <= 14) ?? 720;
    const major = every(day0 < t0 ? day0 + DAY : day0, DAY, (d) => `${month(d)} ${d.getUTCDate()}`);
    if (day0 < t0) major.unshift({ t: t0, label: `${month(new Date(t0))} ${new Date(t0).getUTCDate()}` });
    return { major, minor: every(day0, step * 60_000, (d) => `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`) };
  }
  const monthYear = (d: Date) => (new Date(t0).getUTCFullYear() !== new Date(t1).getUTCFullYear() ? `${month(d)} ${year(d)}` : month(d));
  if (days <= 21) return { major: months(1, monthYear), minor: every(day0, DAY, (d) => String(d.getUTCDate())) };
  if (days <= 190) return { major: months(1, monthYear), minor: every(Math.ceil((t0 / DAY - 4) / 7) * 7 * DAY + 4 * DAY, days <= 120 ? 7 * DAY : 14 * DAY, (d) => String(d.getUTCDate())) };
  if (days <= 900) return { major: months(12, year), minor: months(days <= 500 ? 1 : 3, month) };
  return { major: months(12, year), minor: [] };
}

export function renderGantt(spec: BodySpec): { svg: string; warnings: string[] } {
  const g = parseGantt(spec.body);
  const warnings = [...g.warnings];
  const tasks = g.sections.flatMap((s) => s.tasks);
  const missing = spec.focus.filter((id) => !tasks.some((t) => t.id === id));
  if (missing.length) throw new SpecError(missing.map((id) => `focus: '${id}' is not a task id (${tasks.map((t) => t.id).join(", ")})`));
  const hot = (t: Task) => t.crit || spec.focus.includes(t.id);

  const first = Math.min(...tasks.map((t) => t.start), g.today ?? Infinity);
  const last = Math.max(...tasks.map((t) => t.end), g.today ?? -Infinity);
  const air = last > first ? (last - first) * 0.015 : DAY / 2;
  const [t0, t1] = [first - air, last + air];
  const nameW = Math.max(...tasks.map((t) => textWidth(t.name, 12, { weight: 600 }) + (t.done ? 16 : 0)), ...g.sections.map((s) => textWidth(s.name.toUpperCase(), 9, { mono: true, spacing: 1 })));
  const left = Math.ceil(nameW) + 40;
  const X = (t: number) => left + ((t - t0) / (t1 - t0)) * PLOT;
  const right = left + PLOT;
  const W = right + 12;

  const mid = new Map<string, number>();
  const bands: { y: number; h: number; name: string; line: number }[] = [];
  let y = AXIS + 6;
  for (const s of g.sections) {
    if (!s.tasks.length) {
      warnings.push(`body line ${s.line}: section '${s.name}' has no tasks, so it is not drawn`);
      continue;
    }
    const top = y;
    y += s.name ? EYEBROW : 8;
    for (const t of s.tasks) {
      mid.set(t.id, y + ROW / 2);
      y += ROW;
    }
    y += 6;
    bands.push({ y: top, h: y - top, name: s.name, line: s.line });
    y += PHASE_GAP;
  }
  const bottom = y - PHASE_GAP;
  const box = (t: Task) => (t.milestone ? { x0: X(t.start) - 9, x1: X(t.start) + 9 } : { x0: X(t.start), x1: Math.max(X(t.end), X(t.start) + 4) });

  const out: string[] = [];
  for (const b of bands)
    out.push(
      `<g data-line="${b.line}"><rect x="0" y="${f1(b.y)}" width="${f1(W)}" height="${f1(b.h)}" rx="6" fill="${C.lane}" stroke="${C.grid}"/>`,
      b.name ? txt(14, b.y + 17, b.name.toUpperCase(), C.mute, 9, { mono: true, weight: 700, spacing: 1 }) : "",
      "</g>",
    );
  if (g.weekendsOff && (t1 - t0) / DAY <= 120)
    for (let d = Math.floor(t0 / DAY) * DAY; d < t1; d += DAY)
      if (new Date(d).getUTCDay() === 6) {
        const [a, b] = [Math.max(X(d), left), Math.min(X(d + 2 * DAY), right)];
        if (b > a) out.push(`<rect x="${f1(a)}" y="${AXIS}" width="${f1(b - a)}" height="${f1(bottom - AXIS)}" fill="#ffffff" fill-opacity="0.03"/>`);
      }
  const { major, minor } = axis(t0, t1);
  let clear = -Infinity;
  for (const m of minor) {
    const isMajor = major.some((q) => Math.abs(q.t - m.t) < 1);
    out.push(`<path d="M${f1(X(m.t))},${AXIS - 4}V${f1(bottom)}" stroke="${isMajor ? EDGE : C.grid}"/>`);
    const w = textWidth(m.label, 10, { mono: true });
    if (X(m.t) - w / 2 > clear) {
      out.push(txt(X(m.t), AXIS - 9, m.label, C.mute, 10, { mono: true, anchor: "middle" }));
      clear = X(m.t) + w / 2 + 6;
    }
  }
  major.forEach((m, i) => {
    const end = X(major[i + 1]?.t ?? t1);
    if (!minor.some((q) => Math.abs(q.t - m.t) < 1) && m.t > t0) out.push(`<path d="M${f1(X(m.t))},6V${f1(bottom)}" stroke="${EDGE}"/>`);
    else if (m.t > t0) out.push(`<path d="M${f1(X(m.t))},6V${AXIS - 22}" stroke="${EDGE}"/>`);
    if (end - X(m.t) > textWidth(m.label, 11.5, { weight: 600 }) + 10) out.push(txt(X(m.t) + 6, 16, m.label, C.ink, 11.5, { weight: 600 }));
  });

  const used = new Set<string>();
  const bars: string[] = [];
  for (const t of tasks) {
    const cy = mid.get(t.id)!;
    const b = box(t);
    const kind = t.done ? "done" : t.active ? "active" : "todo";
    const color = hot(t) ? C.accent : t.done ? EDGE : t.active ? PALETTE.blue : PALETTE.light;
    if (t.milestone) used.add("milestone");
    else used.add(kind);
    if (hot(t)) used.add("crit");
    const name = `${t.done ? txt(14, cy + 4, "✓", C.mute, 11) : ""}${txt(t.done ? 30 : 14, cy + 4, t.name, hot(t) ? C.accent : t.done ? C.mute : C.ink, 12, { weight: t.done ? 500 : 600 })}`;
    const fill = t.done ? "#39424f" : t.active ? "#234a80" : hot(t) ? "#4a2c17" : C.node;
    const shape = t.milestone
      ? `<path d="M${f1(X(t.start))},${f1(cy - 9)}l9,9l-9,9l-9,-9Z" fill="${hot(t) ? C.accent : t.done ? "#39424f" : C.node}" stroke="${color}" stroke-width="1.5"/>`
      : `<rect x="${f1(b.x0)}" y="${f1(cy - BAR / 2)}" width="${f1(b.x1 - b.x0)}" height="${BAR}" rx="4" fill="${fill}" stroke="${color}" stroke-width="${hot(t) ? 1.8 : 1.2}"/>`;
    bars.push(`<g data-node="${esc(t.id)}" data-line="${t.line}">${name}${shape}</g>`);
  }

  const taken: { x: number; y0: number; y1: number }[] = [];
  const free = (x: number, a: Task, b: Task) => {
    const [y0, y1] = [Math.min(mid.get(a.id)!, mid.get(b.id)!), Math.max(mid.get(a.id)!, mid.get(b.id)!)];
    const bar = tasks.some((t) => t !== a && t !== b && mid.get(t.id)! > y0 && mid.get(t.id)! < y1 && x > box(t).x0 - 4 && x < box(t).x1 + 4);
    return !bar && !taken.some((k) => Math.abs(k.x - x) < 6 && k.y0 < y1 && k.y1 > y0);
  };
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const wires: string[] = [];
  const rank = (k: Link) => (k.kind === "focus" ? 0 : 1);
  for (const k of [...g.links].sort((p, q) => rank(p) - rank(q))) {
    const [a, b] = [byId.get(k.from)!, byId.get(k.to)!];
    if (a === b) continue;
    const [A, B] = [box(a), box(b)];
    const [ya, yb] = [mid.get(a.id)!, mid.get(b.id)!];
    const down = yb > ya ? 1 : -1;
    const cand = (lo: number, hi: number) => {
      for (let x = lo; x <= hi; x += 2) if (free(x, a, b)) return x;
      return lo;
    };
    let pts: XY[];
    let vx: number;
    const finish = a.milestone ? X(a.start) : A.x1;
    const out0 = ya + down * (a.milestone ? 10 : BAR / 2);
    if (B.x0 >= A.x1 + 22) {
      vx = cand(A.x1 + 8, B.x0 - 14);
      pts = [{ x: A.x1, y: ya }, { x: vx, y: ya }, { x: vx, y: yb }, { x: B.x0 - 1, y: yb }];
    } else if (b.milestone ? Math.abs(X(b.start) - finish) < 6 : B.x0 < finish - 6 && B.x1 >= finish) {
      vx = finish;
      pts = [{ x: vx, y: out0 }, { x: vx, y: yb - down * (b.milestone ? 11 : BAR / 2 + 1) }];
    } else if (B.x1 >= A.x1 + 10) {
      vx = Math.max(A.x1 + 8, b.milestone ? X(b.start) : B.x0 + 6);
      pts = [{ x: A.x1, y: ya }, { x: vx, y: ya }, { x: vx, y: yb - down * (BAR / 2 + 1) }];
    } else {
      vx = cand(Math.max(A.x1, B.x1) + 14, right);
      pts = [{ x: A.x1, y: ya }, { x: vx, y: ya }, { x: vx, y: yb }, { x: B.x1 + 1, y: yb }];
    }
    taken.push({ x: vx, y0: Math.min(ya, yb), y1: Math.max(ya, yb) });
    const color = k.kind === "focus" ? C.accent : C.mute;
    used.add(k.kind === "focus" ? "=>" : k.kind === "dashed" ? "..>" : "->");
    const [p, q] = [pts[pts.length - 2], pts[pts.length - 1]];
    const d = { x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) };
    const at = (back: number, side: number) => `${f1(q.x - d.x * back - d.y * side)},${f1(q.y - d.y * back + d.x * side)}`;
    const line = [...pts.slice(0, -1), { x: q.x - d.x * 6, y: q.y - d.y * 6 }];
    let label = "";
    if (k.label) {
      const w = textWidth(k.label, 10.5, { mono: true });
      const fits = vx + 8 + w <= W - 8;
      const lx = fits ? vx + 8 : A.x0 - 8 - w;
      label = `<rect x="${f1(lx - 3)}" y="${f1(ya - 7)}" width="${f1(w + 6)}" height="14" fill="${C.lane}"/>` + txt(lx, ya + 4, k.label, color, 10.5, { mono: true });
      if (!fits && lx < left) warnings.push(`body line ${k.line}: no room for the label '${k.label}'; shorten it`);
    }
    wires.push(
      `<g data-edge="${esc(k.from)}>${esc(k.to)}" data-line="${k.line}"><path d="${pathD(line)}" fill="none" stroke="${color}" stroke-width="${k.kind === "focus" ? 1.8 : 1.2}"${k.kind === "dashed" ? ` stroke-dasharray="4 3"` : ""}/><path d="M${at(8, -4)}L${at(0, 0)}L${at(8, 4)}Z" fill="${color}"/>${label}</g>`,
    );
  }
  out.push(...bars, ...wires);
  if (g.today !== undefined) {
    const x = X(g.today);
    out.push(`<path d="M${f1(x)},${AXIS - 4}V${f1(bottom + 4)}" stroke="${PALETTE.red}" stroke-dasharray="4 3"/>`, txt(x, bottom + 16, "TODAY", PALETTE.red, 9, { mono: true, weight: 700, spacing: 1, anchor: "middle" }));
  }

  if (tasks.length > 12) warnings.push(`gantt: ${tasks.length} tasks, budget 12; roll some up into their phase or split the plan`);
  for (const s of g.sections) if (s.tasks.length > 5) warnings.push(`gantt ${s.name || "chart"}: ${s.tasks.length} tasks in one section, budget 5`);
  const L = spec.legend;
  const sw = (fill: string, stroke: string, label: string): Item => ({ sw: 22, label, swatch: (x, yy) => `<rect x="${x}" y="${yy - 6}" width="22" height="12" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>` });
  const wire = (key: string, label: string, color: string, dash = ""): Item => ({ sw: 30, label: L[key] ?? label, swatch: (x, yy) => `<path d="M${x},${yy}h24" stroke="${color}" stroke-width="1.3"${dash}/><path d="M${x + 22},${yy - 4}l8,4l-8,4Z" fill="${color}"/>` });
  const legend: Item[] = [];
  if (used.has("done")) legend.push(sw("#39424f", EDGE, L.done ?? "done"));
  if (used.has("active")) legend.push(sw("#234a80", PALETTE.blue, L.active ?? "in progress"));
  if (used.has("todo")) legend.push(sw(C.node, PALETTE.light, L.todo ?? "to do"));
  if (used.has("milestone")) legend.push({ sw: 18, label: L.milestone ?? "milestone", swatch: (x, yy) => `<path d="M${x + 9},${yy - 8}l8,8l-8,8l-8,-8Z" fill="${C.node}" stroke="${PALETTE.light}" stroke-width="1.2"/>` });
  if (used.has("crit")) legend.push(sw("#4a2c17", C.accent, L.crit ?? L.focus ?? "critical"));
  if (used.has("->")) legend.push(wire("->", "finishes before", C.mute));
  if (used.has("..>")) legend.push(wire("..>", "related", C.mute, ` stroke-dasharray="4 3"`));
  if (used.has("=>") && (L["=>"] || g.links.some((k) => k.kind === "focus" && !k.label))) legend.push(wire("=>", "the link that matters", C.accent));
  return compose(spec, { svg: out.join("\n"), x0: 0, y0: 0, w: W, h: bottom + (g.today !== undefined ? 20 : 0), legend, warnings });
}
