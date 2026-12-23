import type { GridSpec, GridEdge } from "../spec.ts";
import type { Box, Geometry } from "./layout.ts";

export const PITCH = 8;
const CH_MARGIN = 16;

type U = number | { gap: number };
type V = number | { gut: number };
interface P {
  u: U;
  v: V;
}
export interface Pt {
  u: number;
  v: number;
}

export interface Routed {
  edge: GridEdge;
  pts: Pt[];
}

export interface RouteResult {
  routes: Routed[];
  gapLevels: number[];
  gutLevels: number[];
}

const key = (e: GridEdge) => e.id ?? `${e.from}>${e.to}`;

export type Side = "u+" | "u-" | "v+" | "v-";

export interface RouteOpts {
  sides?: (e: GridEdge) => [Side, Side] | undefined;
  at?: (e: GridEdge, end: "out" | "in") => number | undefined;
  gutters?: boolean;
  straighten?: boolean;
}

export function route(spec: GridSpec, g: Geometry, opts: RouteOpts = {}): RouteResult {
  const R = spec.ranks.items.length;
  const K = spec.lanes.items.length;
  const B = g.boxes;
  const edges = spec.edges;

  const sideUse = new Map<string, { e: GridEdge; other: string; out: boolean }[]>();
  const use = (node: string, side: Side, e: GridEdge, other: string, out: boolean) => {
    const k = node + "|" + side;
    sideUse.set(k, [...(sideUse.get(k) ?? []), { e, other, out }]);
  };
  const sides = new Map<string, [Side, Side]>();
  const blockedAt = (v: number, r0: number, r1: number, skip: string[]) => {
    for (const b of B.values()) {
      if (skip.includes(b.id)) continue;
      if (b.rank >= r0 && b.rank <= r1 && v >= b.v - 6 && v <= b.v + b.sv + 6) return true;
    }
    return false;
  };
  for (const e of edges) {
    const a = B.get(e.from)!;
    const b = B.get(e.to)!;
    let s: [Side, Side];
    if (b.rank > a.rank) s = ["u+", "u-"];
    else if (b.rank < a.rank) s = ["u-", "u+"];
    else {
      const right = b.v > a.v;
      const lo = right ? a.v + a.sv : b.v + b.sv;
      const hi = right ? b.v : a.v;
      const between = [...B.values()].some((x) => x.rank === a.rank && x.id !== a.id && x.id !== b.id && x.v < hi && x.v + x.sv > lo);
      s = between ? ["u+", "u+"] : right ? ["v+", "v-"] : ["v-", "v+"];
    }
    s = opts.sides?.(e) ?? s;
    sides.set(key(e), s);
    use(e.from, s[0], e, e.to, true);
    use(e.to, s[1], e, e.from, false);
  }
  const center = (b: Box) => ({ u: b.u + b.su / 2, v: b.v + b.sv / 2 });
  const port = new Map<string, Pt>();
  for (const [k, list] of sideUse) {
    const [node, side] = k.split("|") as [string, Side];
    const b = B.get(node)!;
    const alongV = side[0] === "u";
    const len = alongV ? b.sv : b.su;
    const lo = alongV ? b.v : b.u;
    const ordered = [...list].sort((x, y) => {
      if (x.other === y.other && x.out === y.out) return 0;
      const cx = center(B.get(x.other)!);
      const cy = center(B.get(y.other)!);
      return alongV ? cx.v - cy.v || (x.out ? 1 : -1) : cx.u - cy.u;
    });
    const n = ordered.length;
    let pos: number[];
    const fixedAt = ordered.map((o) => opts.at?.(o.e, o.out ? "out" : "in"));
    if (fixedAt.every((a) => a !== undefined)) {
      pos = fixedAt as number[];
      const groups = new Map<number, number[]>();
      pos.forEach((p, i) => groups.set(p, [...(groups.get(p) ?? []), i]));
      for (const [p, idx] of groups) idx.forEach((i, j) => (pos[i] = p + (j - (idx.length - 1) / 2) * 16));
    } else if (alongV && b.sv > 1.6 * 168) {
      const m = 14;
      pos = ordered.map((o) => Math.min(Math.max(center(B.get(o.other)!).v, lo + m), lo + len - m));
      for (let i = 1; i < n; i++) pos[i] = Math.max(pos[i], pos[i - 1] + 14);
      const over = pos[n - 1] - (lo + len - m);
      if (over > 0) pos = pos.map((p) => p - over);
    } else {
      const step = n > 1 ? Math.min(alongV ? 22 : 12, (len - (alongV ? 36 : 20)) / (n - 1)) : 0;
      pos = ordered.map((_, i) => lo + len / 2 + (i - (n - 1) / 2) * step);
    }
    ordered.forEach((o, i) => {
      const fixed = side === "u+" ? b.u + b.su : side === "u-" ? b.u : side === "v+" ? b.v + b.sv : b.v;
      const p: Pt = alongV ? { u: fixed, v: pos[i] } : { u: pos[i], v: fixed };
      port.set(key(o.e) + (o.out ? "|out" : "|in"), p);
    });
  }

  if (opts.straighten) {
    const onSide = (node: string, side: Side) => (sideUse.get(node + "|" + side) ?? []).map((o) => port.get(key(o.e) + (o.out ? "|out" : "|in"))!);
    const fits = (node: string, side: Side, me: Pt, v: number) => {
      const b = B.get(node)!;
      return v >= b.v + 12 && v <= b.v + b.sv - 12 && onSide(node, side).every((q) => q === me || Math.abs(q.v - v) >= 14);
    };
    for (const e of edges) {
      const [s1, s2] = sides.get(key(e))!;
      if (s1[0] !== "u" || s2[0] !== "u") continue;
      const p1 = port.get(key(e) + "|out")!;
      const p2 = port.get(key(e) + "|in")!;
      if (Math.abs(p1.v - p2.v) < 0.5) continue;
      if (fits(e.to, s2, p2, p1.v)) p2.v = p1.v;
      else if (fits(e.from, s1, p1, p2.v)) p1.v = p2.v;
    }
  }

  const gapMid = (gi: number) => (g.gapU[gi + 1][0] + g.gapU[gi + 1][1]) / 2;
  const gutterCenter = (k: number) => (g.gutV[k + 1][0] + g.gutV[k + 1][1]) / 2;
  const pickGutter = (v1: number, v2: number) => {
    const lo = Math.min(v1, v2);
    const hi = Math.max(v1, v2);
    let best = -1;
    let bestCost = Infinity;
    for (let k = -1; k < K; k++) {
      const c = gutterCenter(k);
      const cost = (c >= lo && c <= hi ? 0 : 1000) + Math.abs(c - v2) + 0.5 * Math.abs(c - v1);
      if (cost < bestCost) [best, bestCost] = [k, cost];
    }
    return best;
  };
  const plans = new Map<string, P[]>();
  for (const e of edges) {
    const a = B.get(e.from)!;
    const b = B.get(e.to)!;
    const p1 = port.get(key(e) + "|out")!;
    const p2 = port.get(key(e) + "|in")!;
    const [s1] = sides.get(key(e))!;
    const ra = a.rank;
    const rb = b.rank;
    const skip = [a.id, b.id];
    let plan: P[];
    if (s1[0] === "v" && opts.gutters) {
      const [, s2] = sides.get(key(e))!;
      const kA = s1 === "v+" ? a.lane1 : a.lane0 - 1;
      const kB = s2 === "v+" ? b.lane1 : b.lane0 - 1;
      if (kA === kB) plan = Math.abs(p1.u - p2.u) < 0.5 ? [p1, p2] : [p1, { u: p1.u, v: { gut: kA } }, { u: p2.u, v: { gut: kA } }, p2];
      else {
        let gi = -1;
        let best = Infinity;
        for (let k = -1; k < R; k++) {
          const d = Math.abs(gapMid(k) - (p1.u + p2.u) / 2);
          if (d < best) [gi, best] = [k, d];
        }
        plan = [p1, { u: p1.u, v: { gut: kA } }, { u: { gap: gi }, v: { gut: kA } }, { u: { gap: gi }, v: { gut: kB } }, { u: p2.u, v: { gut: kB } }, p2];
      }
    } else if (s1[0] === "v") {
      const mid = (p1.v + p2.v) / 2;
      plan = Math.abs(p1.u - p2.u) < 1 ? [p1, { u: p1.u, v: p2.v }] : [p1, { u: p1.u, v: mid }, { u: p2.u, v: mid }, p2];
    }
    else if (rb === ra) plan = [p1, { u: { gap: ra }, v: p1.v }, { u: { gap: ra }, v: p2.v }, p2];
    else {
      const down = rb > ra;
      const gNear = down ? ra : ra - 1;
      const gFar = down ? rb - 1 : rb;
      const r0 = Math.min(ra, rb) + 1;
      const r1 = Math.max(ra, rb) - 1;
      const clear = (v: number) => r0 > r1 || !blockedAt(v, r0, r1, skip);
      if (Math.abs(p1.v - p2.v) < 0.5 && clear(p1.v)) plan = [p1, p2];
      else if (clear(p2.v)) plan = [p1, { u: { gap: gNear }, v: p1.v }, { u: { gap: gNear }, v: p2.v }, p2];
      else if (clear(p1.v)) plan = [p1, { u: { gap: gFar }, v: p1.v }, { u: { gap: gFar }, v: p2.v }, p2];
      else {
        const k = pickGutter(p1.v, p2.v);
        plan = [p1, { u: { gap: gNear }, v: p1.v }, { u: { gap: gNear }, v: { gut: k } }, { u: { gap: gFar }, v: { gut: k } }, { u: { gap: gFar }, v: p2.v }, p2];
      }
    }
    plans.set(key(e), plan);
  }

  const approxU = (u: U) => (typeof u === "number" ? u : gapMid(u.gap));
  const approxV = (v: V) => (typeof v === "number" ? v : gutterCenter(v.gut));

  interface Seg {
    id: string;
    lo: number;
    hi: number;
    terms: { at: number; side: -1 | 1 }[];
  }
  const assign = (segs: Seg[]) => {
    const cost = (a: Seg, b: Seg) => {
      let c = 0;
      for (const t of b.terms) if (t.side === -1 && t.at > a.lo + 0.5 && t.at < a.hi - 0.5) c++;
      for (const t of a.terms) if (t.side === 1 && t.at > b.lo + 0.5 && t.at < b.hi - 0.5) c++;
      return c;
    };
    const overlap = (a: Seg, b: Seg) => a.lo < b.hi + PITCH && b.lo < a.hi + PITCH;
    const order: Seg[] = [];
    for (const s of [...segs].sort((a, b) => a.hi - a.lo - (b.hi - b.lo))) {
      let best = 0;
      let bestC = Infinity;
      for (let i = 0; i <= order.length; i++) {
        let c = 0;
        for (let j = 0; j < order.length; j++) if (overlap(s, order[j])) c += j < i ? cost(order[j], s) : cost(s, order[j]);
        if (c < bestC) [best, bestC] = [i, c];
      }
      order.splice(best, 0, s);
    }
    const level = new Map<string, number>();
    order.forEach((s, i) => {
      let l = 0;
      for (let j = 0; j < i; j++) if (overlap(order[j], s)) l = Math.max(l, level.get(order[j].id)! + 1);
      level.set(s.id, l);
    });
    const n = order.length ? Math.max(...level.values()) + 1 : 0;
    return { level, n };
  };

  const segsOf = (pl: P[], horizontal: boolean) => {
    const out: { i: number; ch: number }[] = [];
    for (let i = 0; i + 1 < pl.length; i++) {
      const a = pl[i];
      const b = pl[i + 1];
      if (horizontal && typeof a.u === "object" && typeof b.u === "object" && a.u.gap === b.u.gap) out.push({ i, ch: a.u.gap });
      if (!horizontal && typeof a.v === "object" && typeof b.v === "object" && a.v.gut === b.v.gut) out.push({ i, ch: a.v.gut });
    }
    return out;
  };

  const gapSegs = new Map<number, Seg[]>();
  for (const [id, pl] of plans)
    for (const { i, ch } of segsOf(pl, true)) {
      const va = approxV(pl[i].v);
      const vb = approxV(pl[i + 1].v);
      const here = approxU(pl[i].u);
      const terms: Seg["terms"] = [];
      if (i > 0) terms.push({ at: va, side: approxU(pl[i - 1].u) < here ? -1 : 1 });
      if (i + 2 < pl.length) terms.push({ at: vb, side: approxU(pl[i + 2].u) < here ? -1 : 1 });
      gapSegs.set(ch, [...(gapSegs.get(ch) ?? []), { id, lo: Math.min(va, vb), hi: Math.max(va, vb), terms }]);
    }
  const gapTrack = new Map<string, number>();
  const gapLevels = Array(R + 1).fill(0);
  for (const [ch, segs] of gapSegs) {
    const { level, n } = assign(segs);
    gapLevels[ch + 1] = n;
    for (const [id, l] of level) gapTrack.set(id + "|" + ch, gapMid(ch) + (l - (n - 1) / 2) * PITCH);
  }
  const resolveU = (id: string, u: U) => (typeof u === "number" ? u : gapTrack.get(id + "|" + u.gap)!);

  const gutSegs = new Map<number, Seg[]>();
  for (const [id, pl] of plans)
    for (const { i, ch } of segsOf(pl, false)) {
      const ua = resolveU(id, pl[i].u);
      const ub = resolveU(id, pl[i + 1].u);
      const here = gutterCenter(ch);
      const terms: Seg["terms"] = [];
      if (i > 0) terms.push({ at: ua, side: approxV(pl[i - 1].v) < here ? -1 : 1 });
      if (i + 2 < pl.length) terms.push({ at: ub, side: approxV(pl[i + 2].v) < here ? -1 : 1 });
      gutSegs.set(ch, [...(gutSegs.get(ch) ?? []), { id, lo: Math.min(ua, ub), hi: Math.max(ua, ub), terms }]);
    }
  const gutTrack = new Map<string, number>();
  const gutLevels = Array(K + 1).fill(0);
  for (const [ch, segs] of gutSegs) {
    const { level, n } = assign(segs);
    gutLevels[ch + 1] = n;
    for (const [id, l] of level) gutTrack.set(id + "|" + ch, gutterCenter(ch) + (l - (n - 1) / 2) * PITCH);
  }
  const resolveV = (id: string, v: V) => (typeof v === "number" ? v : gutTrack.get(id + "|" + v.gut)!);

  const routes: Routed[] = edges.map((e) => {
    const id = key(e);
    const pts = plans.get(id)!.map((p) => ({ u: resolveU(id, p.u), v: resolveV(id, p.v) }));
    return { edge: e, pts: dedupe(pts) };
  });
  return { routes, gapLevels, gutLevels };
}

function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && Math.abs(q.u - p.u) < 0.01 && Math.abs(q.v - p.v) < 0.01) continue;
    out.push(p);
  }
  return out.filter((p, i) => {
    if (i === 0 || i === out.length - 1) return true;
    const a = out[i - 1];
    const b = out[i + 1];
    return !((Math.abs(a.u - p.u) < 0.01 && Math.abs(p.u - b.u) < 0.01) || (Math.abs(a.v - p.v) < 0.01 && Math.abs(p.v - b.v) < 0.01));
  });
}

export const channelSize = (n: number, min: number) => Math.max(min, (n - 1) * PITCH + 2 * CH_MARGIN);
