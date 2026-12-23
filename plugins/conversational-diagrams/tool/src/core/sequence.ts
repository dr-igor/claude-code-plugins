import { SpecError, type BodySpec } from "./spec.ts";
import { parseSequence, type Block, type Item as Stmt, type Message } from "./body/sequence.ts";
import { C, MONO, PALETTE } from "./theme.ts";
import { esc, f1, textWidth, wrap } from "./text.ts";
import { compose, type Item } from "./frame.ts";

const FS = 10.5;
const GUARD = 10;
const BAR = 8;
const HEAD_H = 40;
const PAD = 14;
const EDGE = "#46505f";
const CALL = PALETTE.light;

const mono = (s: string, size = FS) => textWidth(s, size, { mono: true });
const txt = (x: number, y: number, s: string, o: { fill?: string; size?: number; anchor?: string; weight?: number; mono?: boolean; spacing?: number } = {}) =>
  `<text x="${f1(x)}" y="${f1(y)}" fill="${o.fill ?? C.ink}" font-size="${o.size ?? FS}"${o.mono === false ? "" : ` font-family="${esc(MONO)}"`}${o.weight ? ` font-weight="${o.weight}"` : ""}${o.spacing ? ` letter-spacing="${o.spacing}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""}>${esc(s)}</text>`;

function head(kind: Message["kind"], x: number, y: number, dir: number, color: string): string {
  const b = x - dir * 9;
  if (kind === "async") return `<path d="M${f1(b)},${f1(y - 4.5)}L${f1(x)},${f1(y)}L${f1(b)},${f1(y + 4.5)}" fill="none" stroke="${color}" stroke-width="1.4"/>`;
  if (kind === "lost") return `<path d="M${f1(x - dir * 12)},${f1(y - 4.5)}l9,9m0,-9l-9,9" fill="none" stroke="${color}" stroke-width="1.6"/>`;
  return `<path d="M${f1(b)},${f1(y - 4.5)}L${f1(x)},${f1(y)}L${f1(b)},${f1(y + 4.5)}Z" fill="${color}"/>`;
}
const dashOf = (k: Message["kind"]) => (k === "return" || k === "async" ? "5 4" : undefined);

function* walk(items: Stmt[], blocks: Block[] = []): Generator<{ s: Stmt; blocks: Block[] }> {
  for (const s of items) {
    yield { s, blocks };
    if (s.t === "block") for (const r of s.regions) yield* walk(r.items, [...blocks, s]);
  }
}

export function renderSequence(spec: BodySpec): { svg: string; warnings: string[] } {
  const { participants: ps, items, numbered } = parseSequence(spec.body);
  const all = [...walk(items)];
  const messages = all.filter((x) => x.s.t === "message").map((x) => x.s as Message);
  if (!ps.length) throw new SpecError(["body: no participants; write at least one message, e.g. 'App->>API: GET /user'"]);
  const errs = [
    ...spec.focus.filter((id) => !ps.some((p) => p.id === id)).map((id) => `focus: '${id}' is not a participant (${ps.map((p) => p.id).join(", ")})`),
    ...Object.keys(spec.tags).filter((id) => !ps.some((p) => p.id === id)).map((id) => `tags.${id}: not a participant (${ps.map((p) => p.id).join(", ")})`),
  ];
  if (errs.length) throw new SpecError(errs);

  const col = new Map(ps.map((p, i) => [p.id, i]));
  const headW = ps.map((p) => Math.max(96, Math.ceil(Math.max(textWidth(p.label, 12.5, { weight: 600 }), mono((spec.tags[p.id] ?? "").toUpperCase(), 8.5) * 1.12) + 2 * PAD)));
  const gap = ps.slice(1).map((_, i) => Math.max((headW[i] + headW[i + 1]) / 2 + 24, 120));
  const number = new Map(messages.map((m, i) => [m, i + 1]));
  const label = (m: Message) => (numbered ? `${number.get(m)}. ` : "") + m.text;
  const need = (a: number, b: number, w: number) => {
    const have = gap.slice(a, b).reduce((x, y) => x + y, 0);
    if (have < w) for (let i = a; i < b; i++) gap[i] += (w - have) / (b - a);
  };
  const spans = messages.map((m) => ({ a: Math.min(col.get(m.from)!, col.get(m.to)!), b: Math.max(col.get(m.from)!, col.get(m.to)!), w: mono(label(m)) + 2 * PAD + 12 }));
  const cols = (b: Block): number[] => [...walk([b])].flatMap(({ s }) => (s.t === "message" ? [col.get(s.from)!, col.get(s.to)!] : s.t === "note" ? s.of.map((x) => col.get(x)!) : []));
  const depth = (b: Block): number => Math.max(0, ...b.regions.flatMap((r) => r.items.filter((i): i is Block => i.t === "block" && i.op !== "focus").map((i) => 1 + depth(i))));
  for (const { s } of all) {
    if (s.t === "block" && s.op !== "focus") {
      const c = cols(s);
      const a = Math.min(...c);
      if (c.length && a < ps.length - 1) for (const r of s.regions) if (r.guard) spans.push({ a, b: a + 1, w: mono(`[${r.guard}]`, GUARD) + 2 * PAD + 12 });
    }
    if (s.t === "message" && s.from === s.to && col.get(s.from)! < ps.length - 1) spans.push({ a: col.get(s.from)!, b: col.get(s.from)! + 1, w: 34 + mono(label(s)) + 2 * PAD });
    if (s.t === "note") {
      const c = s.of.map((x) => col.get(x)!);
      const w = Math.min(170, textWidth(s.text, 11) + 20) + 24;
      if (s.side === "right" && c[0] < ps.length - 1) spans.push({ a: c[0], b: c[0] + 1, w });
      if (s.side === "left" && c[0] > 0) spans.push({ a: c[0] - 1, b: c[0], w });
    }
  }
  for (const s of spans.sort((p, q) => p.b - p.a - (q.b - q.a))) if (s.b > s.a) need(s.a, s.b, s.w);
  const X = [headW[0] / 2];
  for (const [i, g] of gap.entries()) X.push(Math.round(X[i] + g));

  let y = HEAD_H + 12;
  let x0 = X[0] - headW[0] / 2;
  let x1 = X.at(-1)! + headW.at(-1)! / 2;
  const reach = (a: number, b: number) => ((x0 = Math.min(x0, a)), (x1 = Math.max(x1, b)));
  const frames: string[] = [];
  const lines: string[] = [];
  const texts: string[] = [];
  const bars: { i: number; y0: number; y1: number; level: number }[] = [];
  const open = ps.map(() => [] as { y0: number; line: number }[]);
  const used = new Set<string>();
  const warnings: string[] = [];
  const brackets: { y0: number; y1: number; label: string; line: number }[] = [];
  const nth = new Map<string, number>();

  const close = (i: number, at: number, line: number) => {
    const o = open[i].pop();
    if (!o) warnings.push(`body line ${line}: '${ps[i].id}' has no open activation bar to close; add '+' to the message that starts its work, or drop the '-'`);
    else bars.push({ i, y0: o.y0, y1: at, level: open[i].length });
  };
  const touch = (i: number, dir: number, extra = 0) => {
    const n = open[i].length + extra;
    return n ? X[i] + (dir < 0 ? -BAR / 2 : BAR / 2 + (n - 1) * 4) : X[i];
  };
  const knock = (x: number, yy: number, w: number) => `<rect x="${f1(x)}" y="${f1(yy - 9)}" width="${f1(w)}" height="12" fill="${C.bg}"/>`;

  const message = (m: Message, accent: boolean) => {
    const [a, b] = [col.get(m.from)!, col.get(m.to)!];
    const color = accent ? C.accent : m.kind === "lost" ? PALETTE.red : m.kind === "call" ? CALL : C.mute;
    const kind = accent ? "focus" : m.kind;
    used.add(kind).add(m.kind);
    const key = `${m.from}>${m.to}`;
    nth.set(key, (nth.get(key) ?? 0) + 1);
    const g: string[] = [`<g data-edge="${esc(m.from)}>${esc(m.to)}#${nth.get(key)}" data-line="${m.line}">`];
    const stroke = `fill="none" stroke="${color}" stroke-width="${accent ? 1.8 : 1.4}"${dashOf(m.kind) ? ` stroke-dasharray="${dashOf(m.kind)}"` : ""}`;
    const s = label(m);
    const fill = accent ? C.accent : m.kind === "call" ? C.ink : C.mute;
    if (a === b) {
      y += 24;
      const from = touch(a, 1);
      if (m.activate) open[a].push({ y0: y + 18, line: m.line });
      const to = touch(a, 1);
      const out = Math.max(from, to) + 26;
      g.push(`<path d="M${f1(from)},${f1(y)}H${f1(out - 6)}q6,0 6,6V${f1(y + 12)}q0,6 -6,6H${f1(to + 4)}" ${stroke}/>`, head(m.kind, to, y + 18, -1, color), txt(out + 8, y + 12.5, s, { fill }));
      reach(from, out + 8 + mono(s));
      if (m.deactivate) close(a, y + 18, m.line);
      y += 18;
    } else {
      y += 34;
      const dir = b > a ? 1 : -1;
      const from = touch(a, dir);
      const to = touch(b, -dir, m.activate ? 1 : 0);
      const [l, r] = [Math.min(a, b), Math.max(a, b)];
      let c = (from + to) / 2;
      let onLifeline = false;
      if (r - l > 1) {
        const k = Array.from({ length: r - l }, (_, i) => r - 1 - i).find((i) => X[i + 1] - X[i] >= mono(s) + 2 * PAD);
        if (k !== undefined) c = (X[k] + X[k + 1]) / 2;
        else onLifeline = true;
      }
      g.push(`<path d="M${f1(from)},${f1(y)}H${f1(to - dir * (m.kind === "async" ? 1 : m.kind === "lost" ? 14 : 6))}" ${stroke}/>`, head(m.kind, to, y, dir, color));
      if (s) g.push(onLifeline ? knock(c - mono(s) / 2 - 4, y - 7, mono(s) + 8) : "", txt(c, y - 7, s, { fill, anchor: "middle" }));
      if (m.activate) open[b].push({ y0: y, line: m.line });
      if (m.deactivate) close(a, y, m.line);
    }
    lines.push(g.join("") + "</g>");
  };

  const block = (b: Block, accent: boolean) => {
    if (b.op === "focus") {
      const top = y;
      run(b.regions[0].items, true);
      if (y === top) warnings.push(`body line ${b.line}: this focus block has no messages, so nothing is marked`);
      else if (b.regions[0].guard) brackets.push({ y0: top + 14, y1: y + 6, label: b.regions[0].guard, line: b.line });
      return;
    }
    const c = cols(b);
    if (!c.length) {
      warnings.push(`body line ${b.line}: this '${b.op}' block is empty, so it is not drawn`);
      return;
    }
    const d = depth(b);
    const [l, r] = [Math.min(...c), Math.max(...c)];
    const tab = Math.ceil(textWidth(b.op.toUpperCase(), 8.5, { mono: true, spacing: 1 })) + 14;
    const fx = X[l] - 20 - tab - d * 12;
    y += 18;
    const fy = y;
    let fr = X[r] + 20 + d * 12;
    const parts: string[] = [];
    b.regions.forEach((reg, i) => {
      if (i) {
        y += 18;
        parts.push(`<path d="M${f1(fx)},${f1(y)}H__R__" stroke="${EDGE}" stroke-dasharray="4 3"/>`);
      }
      const gx = X[l] + BAR / 2 + Math.max(0, open[l].length - 1) * 4 + 8;
      if (reg.guard) texts.push(txt(gx, y + 14, `[${reg.guard}]`, { fill: C.mute, size: GUARD }));
      fr = Math.max(fr, reg.guard ? gx + mono(`[${reg.guard}]`, GUARD) + 10 : 0);
      if (reg.guard) y += 10;
      run(reg.items, accent);
      for (const { s } of walk(reg.items)) if (s.t === "message" && s.from === s.to && col.get(s.from) === r) fr = Math.max(fr, X[r] + 50 + mono(label(s)));
    });
    y += 16;
    frames.push(
      `<g data-line="${b.line}"><rect x="${f1(fx)}" y="${f1(fy)}" width="${f1(fr - fx)}" height="${f1(y - fy)}" rx="6" fill="#ffffff" fill-opacity="0.025" stroke="${EDGE}"/>`,
      ...parts.map((p) => p.replace("__R__", f1(fr))),
      `<path d="M${f1(fx)},${f1(fy + 18)}h${f1(tab - 6)}q6,0 6,-6v-12" fill="none" stroke="${EDGE}"/>`,
      txt(fx + 7, fy + 12.5, b.op.toUpperCase(), { fill: C.mute, size: 8.5, weight: 700, spacing: 1 }) + "</g>",
    );
    reach(fx, fr);
  };

  const run = (list: Stmt[], accent: boolean) => {
    for (const s of list) {
      if (s.t === "message") message(s, accent);
      else if (s.t === "block") block(s, accent);
      else if (s.t === "bar") {
        const i = col.get(s.id)!;
        if (s.on) open[i].push({ y0: y + 4, line: s.line });
        else close(i, y + 4, s.line);
      } else {
        const c = s.of.map((id) => col.get(id)!);
        const [l, r] = [Math.min(...c), Math.max(...c)];
        const over = s.side === "over";
        const max = over && r > l ? X[r] - X[l] + 40 : 170;
        const body = wrap(s.text, 11, max - 20);
        const w = over && r > l ? max : Math.max(...body.map((t) => textWidth(t, 11))) + 20;
        const nx = over ? (X[l] + X[r]) / 2 - w / 2 : s.side === "right" ? X[r] + 14 : X[l] - 14 - w;
        const nh = body.length * 15 + 11;
        y += 16;
        texts.push(
          `<g data-line="${s.line}"><rect x="${f1(nx)}" y="${f1(y)}" width="${f1(w)}" height="${nh}" rx="3" fill="${C.badge}"/>`,
          ...body.map((t, i) => txt(over ? nx + w / 2 : nx + 10, y + 17 + i * 15, t, { size: 11, mono: false, fill: C.ink, anchor: over ? "middle" : undefined })),
          "</g>",
        );
        reach(nx, nx + w);
        y += nh;
      }
    }
  };
  run(items, false);
  y += 22;
  open.forEach((o, i) => {
    for (const { line } of o) warnings.push(`body line ${line}: the activation bar on '${ps[i].id}' is never closed; add '-' to the message that ends its work ('${ps[i].id}-->>-…')`);
    while (o.length) bars.push({ i, y0: o.pop()!.y0, y1: y - 10, level: o.length });
  });

  const bx = x1 + 14;
  const marks: string[] = [];
  for (const b of brackets) {
    const t = wrap(b.label, 12, 130, { weight: 600 });
    const mid = (b.y0 + b.y1) / 2;
    marks.push(
      `<g data-line="${b.line}"><path d="M${f1(bx)},${f1(b.y0)}h5q5,0 5,5V${f1(b.y1 - 5)}q0,5 -5,5h-5" fill="none" stroke="${C.accent}" stroke-width="1.8"/>`,
      ...t.map((s, i) => txt(bx + 20, mid + 4 + (i - (t.length - 1) / 2) * 16, s, { fill: C.accent, size: 12, weight: 600, mono: false })),
      "</g>",
    );
    x1 = Math.max(x1, bx + 20 + Math.max(...t.map((s) => textWidth(s, 12, { weight: 600 }))));
  }

  const fragments = all.filter((x) => x.s.t === "block" && x.s.op !== "focus");
  if (ps.length > 5) warnings.push(`sequence: ${ps.length} participants, budget 5; split off a detail diagram`);
  if (messages.length > 12) warnings.push(`sequence: ${messages.length} messages, budget 12; draw the main path here and the failure path on its own`);
  if (fragments.some((x) => x.blocks.some((b) => b.op !== "focus"))) warnings.push("sequence: a block inside a block is hard to trace; split it into two diagrams");
  for (const { s } of fragments) if (s.t === "block" && s.regions.length > 2) warnings.push(`body line ${s.line}: this '${s.op}' has ${s.regions.length} branches, budget 2`);

  const out: string[] = [];
  ps.forEach((_, i) => out.push(`<path d="M${f1(X[i])},${HEAD_H}V${f1(y)}" stroke="${EDGE}" stroke-dasharray="3 4"/>`));
  out.push(...frames);
  for (const b of bars.sort((p, q) => p.level - q.level))
    out.push(`<rect x="${f1(X[b.i] - BAR / 2 + b.level * 4)}" y="${f1(b.y0)}" width="${BAR}" height="${f1(Math.max(6, b.y1 - b.y0))}" fill="${C.badge}" stroke="${C.mute}" stroke-width="0.8"/>`);
  out.push(...texts, ...lines, ...marks);
  ps.forEach((p, i) => {
    const f = spec.focus.includes(p.id);
    const tag = spec.tags[p.id]?.toUpperCase();
    const x = X[i] - headW[i] / 2;
    out.push(
      `<g data-node="${esc(p.id)}" data-line="${p.line}"><rect x="${f1(x)}" y="0" width="${headW[i]}" height="${HEAD_H}" rx="${p.actor ? HEAD_H / 2 : 6}" fill="${C.node}" stroke="${f ? C.accent : EDGE}"${f ? ' stroke-width="2"' : ""}/>`,
      tag ? txt(X[i], 14.5, tag, { fill: f ? C.accent : C.mute, size: 8.5, weight: 700, spacing: 1, anchor: "middle" }) : "",
      txt(X[i], tag ? 29.5 : 24.5, p.label, { size: 12.5, weight: 600, anchor: "middle", mono: false }) + "</g>",
    );
  });

  const arrow = (kind: Message["kind"], text: string, color: string): Item => ({
    sw: 36,
    label: text,
    swatch: (x, yy) => `<path d="M${x},${yy}h${kind === "async" ? 35 : kind === "lost" ? 22 : 30}" stroke="${color}" stroke-width="1.4"${dashOf(kind) ? ` stroke-dasharray="${dashOf(kind)}"` : ""}/>` + head(kind, x + 36, yy, 1, color),
  });
  const L = spec.legend;
  const legend: Item[] = [];
  if (used.has("call")) legend.push(arrow("call", L.call ?? "call", CALL));
  if (used.has("return")) legend.push(arrow("return", L.return ?? "return", C.mute));
  if (used.has("async")) legend.push(arrow("async", L.async ?? "async, no reply expected", C.mute));
  if (used.has("lost")) legend.push(arrow("lost", L.lost ?? "never arrives", PALETTE.red));
  if (bars.length) legend.push({ sw: 8, label: L.active ?? "busy", swatch: (x, yy) => `<rect x="${x}" y="${yy - 8}" width="8" height="16" fill="${C.badge}" stroke="${C.mute}" stroke-width="0.8"/>` });
  const unnamed = all.some(({ s }) => s.t === "block" && s.op === "focus" && !s.regions[0].guard);
  if (spec.focus.length || (used.has("focus") && (unnamed || L.focus))) legend.push({ sw: 22, label: L.focus ?? "focus", swatch: (x, yy) => `<rect x="${x}" y="${yy - 7}" width="22" height="14" rx="3" fill="${C.node}" stroke="${C.accent}"/>` });
  return compose(spec, { svg: out.join("\n"), x0, y0: 0, w: x1 - x0, h: y, legend, warnings });
}
