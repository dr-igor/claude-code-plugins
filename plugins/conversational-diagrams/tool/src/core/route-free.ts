import type { XY, Rect } from "./grid/path.ts";

export type FreeSide = "top" | "bottom" | "left" | "right";
export const SIDES: FreeSide[] = ["top", "bottom", "left", "right"];

export interface FreeBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  center?: boolean;
}
export interface FreeEdge {
  id: string;
  from: string;
  to: string;
  fromY?: number;
  toY?: number;
  fromSides?: FreeSide[];
  toSides?: FreeSide[];
  accent?: boolean;
}
export interface FreeOpts {
  stub: number;
  margin?: number;
  extra?: Rect[];
  centerPull?: number;
}

const STEP = 4;
const BEND = 60;
const CROSS = 140;
const NEAR = 8;
const INSET = 16;
const PORT_GAP = 16;
const PAD = 72;

const DX = [1, -1, 0, 0];
const DY = [0, 0, 1, -1];
const REV = [1, 0, 3, 2];
const outward: Record<FreeSide, number> = { right: 0, left: 1, bottom: 2, top: 3 };

interface Port {
  side: FreeSide;
  p: XY;
  s: XY;
  cost: number;
}

class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const k = this.k;
    const v = this.v;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): number {
    const k = this.k;
    const v = this.v;
    const top = v[0];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

export function routeFree(boxes: Map<string, FreeBox>, edges: FreeEdge[], o: FreeOpts): { routes: Map<string, XY[]>; warnings: string[] } {
  const margin = o.margin ?? 8;
  const pull = o.centerPull ?? 0.08;
  const warnings: string[] = [];
  const all = [...boxes.values()];
  const minX = Math.min(...all.map((b) => b.x)) - PAD;
  const maxX = Math.max(...all.map((b) => b.x + b.w)) + PAD;
  const minY = Math.min(...all.map((b) => b.y)) - PAD;
  const maxY = Math.max(...all.map((b) => b.y + b.h)) + PAD;

  const snap = (v: number) => Math.round(v * 2) / 2;
  const xsSet = new Set<number>();
  const ysSet = new Set<number>();
  for (let x = Math.floor(minX / STEP) * STEP; x <= maxX; x += STEP) xsSet.add(x);
  for (let y = Math.floor(minY / STEP) * STEP; y <= maxY; y += STEP) ysSet.add(y);
  for (const e of edges) for (const y of [e.fromY, e.toY]) if (y !== undefined) for (const d of [0, -8, 8]) ysSet.add(snap(y + d));
  const xs = [...xsSet].sort((a, b) => a - b);
  const ys = [...ysSet].sort((a, b) => a - b);
  const NX = xs.length;
  const NY = ys.length;
  const xi = new Map(xs.map((x, i) => [x, i]));
  const yi = new Map(ys.map((y, i) => [y, i]));
  const at = (i: number, j: number) => j * NX + i;

  const wall = new Uint8Array(NX * NY);
  const rects = [...all.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })), ...(o.extra ?? [])];
  for (const r of rects)
    for (let j = 0; j < NY; j++) {
      const y = ys[j];
      if (y <= r.y - margin || y >= r.y + r.h + margin) continue;
      for (let i = 0; i < NX; i++) {
        const x = xs[i];
        if (x > r.x - margin && x < r.x + r.w + margin) wall[at(i, j)] = 1;
      }
    }
  const hOn = new Uint8Array(NX * NY);
  const vOn = new Uint8Array(NX * NY);
  const hNear = new Uint8Array(NX * NY);
  const vNear = new Uint8Array(NX * NY);
  const stubOn = new Uint8Array(NX * NY);
  const usedPorts: { box: string; side: FreeSide; p: XY }[] = [];

  const mark = (pts: XY[], stubs: [number, number]) => {
    for (let s = 0; s + 1 < pts.length; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const isStub = s < stubs[0] || s >= pts.length - 1 - stubs[1];
      if (Math.abs(a.y - b.y) < 0.01) {
        const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
        for (let j = 0; j < NY; j++) {
          const dy = Math.abs(ys[j] - a.y);
          if (dy >= NEAR) continue;
          for (let i = 0; i < NX; i++) {
            if (xs[i] < x0 - NEAR + 0.01 || xs[i] > x1 + NEAR - 0.01) continue;
            hNear[at(i, j)] = 1;
            if (dy < 0.01 && xs[i] >= x0 && xs[i] <= x1) {
              hOn[at(i, j)] = 1;
              if (isStub) stubOn[at(i, j)] = 1;
            }
          }
        }
      } else {
        const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
        for (let i = 0; i < NX; i++) {
          const dx = Math.abs(xs[i] - a.x);
          if (dx >= NEAR) continue;
          for (let j = 0; j < NY; j++) {
            if (ys[j] < y0 - NEAR + 0.01 || ys[j] > y1 + NEAR - 0.01) continue;
            vNear[at(i, j)] = 1;
            if (dx < 0.01 && ys[j] >= y0 && ys[j] <= y1) {
              vOn[at(i, j)] = 1;
              if (isStub) stubOn[at(i, j)] = 1;
            }
          }
        }
      }
    }
  };

  const ports = (b: FreeBox, sides: FreeSide[], fixedY: number | undefined): Port[] => {
    const out: Port[] = [];
    const taken = (side: FreeSide, p: XY) => usedPorts.some((u) => u.box === b.id && u.side === side && Math.abs(u.p.x - p.x) + Math.abs(u.p.y - p.y) < PORT_GAP - 0.01);
    for (const side of sides) {
      const d = outward[side];
      const cand: { p: XY; cost: number }[] = [];
      if (fixedY !== undefined) {
        if (side === "top" || side === "bottom") continue;
        const x = side === "left" ? b.x : b.x + b.w;
        for (const [dy, c] of [[0, 0], [-8, 6], [8, 6]] as const) cand.push({ p: { x, y: snap(fixedY + dy) }, cost: c });
      } else if (b.center) {
        const p = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        if (side === "top" || side === "bottom") cand.push({ p: { x: p.x, y: side === "top" ? b.y : b.y + b.h }, cost: 0 });
        else cand.push({ p: { x: side === "left" ? b.x : b.x + b.w, y: p.y }, cost: 0 });
      } else if (side === "top" || side === "bottom") {
        const y = side === "top" ? b.y : b.y + b.h;
        const c = b.x + b.w / 2;
        for (let x = Math.ceil((b.x + INSET) / 8) * 8; x <= b.x + b.w - INSET; x += 8) cand.push({ p: { x, y }, cost: Math.abs(x - c) * pull });
      } else {
        const x = side === "left" ? b.x : b.x + b.w;
        const c = b.y + b.h / 2;
        for (let y = Math.ceil((b.y + INSET) / 8) * 8; y <= b.y + b.h - INSET; y += 8) cand.push({ p: { x, y }, cost: Math.abs(y - c) * pull });
      }
      for (const { p, cost } of cand) {
        if (taken(side, p)) continue;
        const s = { x: p.x + DX[d] * o.stub, y: p.y + DY[d] * o.stub };
        const i = xi.get(s.x);
        const j = yi.get(s.y);
        if (i === undefined || j === undefined || wall[at(i, j)]) continue;
        let clear = true;
        for (let t = STEP; t <= o.stub && clear; t += STEP) {
          const q = { x: p.x + DX[d] * t, y: p.y + DY[d] * t };
          const qi = xi.get(q.x);
          const qj = yi.get(q.y);
          if (qi === undefined || qj === undefined) continue;
          const k = at(qi, qj);
          if ((d < 2 ? hNear[k] : vNear[k]) || hOn[k] || vOn[k]) clear = false;
        }
        if (clear) out.push({ side, p, s, cost });
      }
    }
    return out;
  };

  const order = edges
    .map((e, k) => ({ e, k }))
    .sort((a, b) => {
      if (!!a.e.accent !== !!b.e.accent) return a.e.accent ? -1 : 1;
      const d = (e: FreeEdge) => {
        const p = boxes.get(e.from)!;
        const q = boxes.get(e.to)!;
        return Math.abs(p.x + p.w / 2 - q.x - q.w / 2) + Math.abs(p.y + p.h / 2 - q.y - q.h / 2);
      };
      return d(a.e) - d(b.e) || a.k - b.k;
    });

  const N = NX * NY * 4;
  const g = new Float64Array(N);
  const prev = new Int32Array(N);
  const base = order.map((x) => x.e);
  const tries: FreeEdge[][] = [base, ...base.slice(1).map((e) => [e, ...base.filter((x) => x !== e)]), [...base].reverse()];
  let best: { routes: Map<string, XY[]>; fails: string[]; cost: number } | undefined;
  for (const t of tries) {
    const r = once(t);
    if (!best || r.cost < best.cost - 0.5) best = r;
  }
  warnings.push(...best!.fails);
  return { routes: best!.routes, warnings };

  function once(seq: FreeEdge[]): { routes: Map<string, XY[]>; fails: string[]; cost: number } {
    hOn.fill(0);
    vOn.fill(0);
    hNear.fill(0);
    vNear.fill(0);
    stubOn.fill(0);
    usedPorts.length = 0;
    const routes = new Map<string, XY[]>();
    const fails: string[] = [];
    let total = 0;
    for (const e of seq) {
      const A = boxes.get(e.from)!;
      const B = boxes.get(e.to)!;
      const defSides = (y: number | undefined): FreeSide[] => (y !== undefined ? ["left", "right"] : SIDES);
      if (A === B && e.fromY === undefined && e.toY === undefined) {
        const pts = loop(A, e.fromSides ?? e.toSides ?? ["top", "bottom", "right", "left"]);
        if (pts) {
          total += 3 * BEND;
          routes.set(e.id, pts);
          mark(pts, [1, 1]);
          const side = pts[1].y < A.y ? "top" : pts[1].y > A.y + A.h ? "bottom" : pts[1].x < A.x ? "left" : "right";
          usedPorts.push({ box: A.id, side, p: pts[0] }, { box: A.id, side, p: pts[3] });
          continue;
        }
      }
      const src = ports(A, e.fromSides ?? defSides(e.fromY), e.fromY);
      const dst = ports(B, e.toSides ?? defSides(e.toY), e.toY);
      const path = src.length && dst.length ? search(src, dst, B) : undefined;
      if (!path) {
        fails.push(`[restructure] no clean path for ${e.from} → ${e.to}; the boxes around it leave no corridor; move a box out of the way or change exits`);
        total += 1e6;
        const a = { x: A.x + A.w / 2, y: A.y + A.h };
        const b = { x: B.x + B.w / 2, y: B.y };
        routes.set(e.id, [a, { x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }, b]);
        continue;
      }
      total += path.cost;
      routes.set(e.id, path.pts);
      mark(path.pts, [1, 1]);
      usedPorts.push({ box: A.id, side: path.a.side, p: path.a.p }, { box: B.id, side: path.b.side, p: path.b.p });
    }
    return { routes: new Map(edges.filter((e) => routes.has(e.id)).map((e) => [e.id, routes.get(e.id)!])), fails, cost: total };
  }

  function loop(b: FreeBox, sides: FreeSide[]): XY[] | undefined {
    for (const side of sides) {
      const d = outward[side];
      const vertical = d >= 2;
      const [cx, cy] = [Math.round((b.x + b.w / 2) / STEP) * STEP, Math.round((b.y + b.h / 2) / STEP) * STEP];
      const half = Math.min(16, Math.floor(((vertical ? b.w : b.h) / 2 - 12) / STEP) * STEP);
      if (half < 8) continue;
      const base = { top: b.y, bottom: b.y + b.h, left: b.x, right: b.x + b.w }[side];
      const far = base + (DX[d] + DY[d]) * (o.stub + 4);
      const at2 = (along: number, out: number) => (vertical ? { x: cx + along, y: out } : { x: out, y: cy + along });
      const pts = [at2(-half, base), at2(-half, far), at2(half, far), at2(half, base)];
      let clear = !usedPorts.some((u) => u.box === b.id && u.side === side);
      for (let s = -half; s <= half && clear; s += STEP) {
        const q = at2(s, far);
        const [i, j] = [xi.get(q.x), yi.get(q.y)];
        if (i !== undefined && j !== undefined) clear = !wall[at(i, j)] && !hOn[at(i, j)] && !vOn[at(i, j)];
      }
      if (clear) return pts;
    }
    return undefined;
  }

  function search(src: Port[], dst: Port[], B: FreeBox): { pts: XY[]; a: Port; b: Port; cost: number } | undefined {
    g.fill(Infinity);
    prev.fill(-1);
    const tx0 = B.x - o.stub;
    const tx1 = B.x + B.w + o.stub;
    const ty0 = B.y - o.stub;
    const ty1 = B.y + B.h + o.stub;
    const h = (x: number, y: number) => Math.max(tx0 - x, 0, x - tx1) + Math.max(ty0 - y, 0, y - ty1);
    const goal = new Map<number, Port[]>();
    for (const p of dst) {
      const k = at(xi.get(p.s.x)!, yi.get(p.s.y)!);
      goal.set(k, [...(goal.get(k) ?? []), p]);
    }
    const heap = new Heap();
    const startPort = new Map<number, Port>();
    for (const p of src) {
      const d = outward[p.side];
      const s = at(xi.get(p.s.x)!, yi.get(p.s.y)!) * 4 + d;
      const c = o.stub + p.cost;
      if (c < g[s]) {
        g[s] = c;
        startPort.set(s, p);
        heap.push(c + h(p.s.x, p.s.y), s);
      }
    }
    let best: { state: number; port: Port; cost: number } | undefined;
    const finals = new Map<number, { state: number; port: Port; cost: number }>();
    let fid = 0;
    while (heap.size) {
      const s = heap.pop();
      if (s < 0) {
        best = finals.get(s);
        break;
      }
      const cell = s >> 2;
      const d = s & 3;
      const i = cell % NX;
      const j = (cell / NX) | 0;
      const gs = g[s];
      const gp = goal.get(cell);
      if (gp)
        for (const p of gp) {
          const din = REV[outward[p.side]];
          if (d === REV[din]) continue;
          const c = gs + (d === din ? 0 : BEND) + o.stub + p.cost;
          const id = -(++fid);
          finals.set(id, { state: s, port: p, cost: c });
          heap.push(c, id);
        }
      for (let d2 = 0; d2 < 4; d2++) {
        if (d2 === REV[d]) continue;
        const ni = i + DX[d2];
        const nj = j + DY[d2];
        if (ni < 0 || nj < 0 || ni >= NX || nj >= NY) continue;
        const nc = at(ni, nj);
        if (wall[nc] || stubOn[nc]) continue;
        const horizontal = d2 < 2;
        if (horizontal ? hNear[nc] : vNear[nc]) continue;
        let c = gs + Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]) + (d2 === d ? 0 : BEND);
        if (horizontal ? vOn[nc] : hOn[nc]) c += CROSS;
        const ns = nc * 4 + d2;
        if (c < g[ns]) {
          g[ns] = c;
          prev[ns] = s;
          heap.push(c + h(xs[ni], ys[nj]), ns);
        }
      }
    }
    if (!best) return undefined;
    const cells: XY[] = [];
    let s = best.state;
    let first = s;
    while (s >= 0) {
      const cell = s >> 2;
      cells.push({ x: xs[cell % NX], y: ys[(cell / NX) | 0] });
      first = s;
      s = prev[s];
    }
    cells.reverse();
    const a = startPort.get(first)!;
    const raw = [a.p, ...cells, best.port.p];
    const pts: XY[] = [];
    for (const p of raw) {
      if (pts.length && Math.abs(pts[pts.length - 1].x - p.x) < 0.01 && Math.abs(pts[pts.length - 1].y - p.y) < 0.01) continue;
      while (pts.length >= 2) {
        const [u, v] = [pts[pts.length - 2], pts[pts.length - 1]];
        if ((Math.abs(u.x - v.x) < 0.01 && Math.abs(v.x - p.x) < 0.01) || (Math.abs(u.y - v.y) < 0.01 && Math.abs(v.y - p.y) < 0.01)) pts.pop();
        else break;
      }
      pts.push(p);
    }
    return { pts, a, b: best.port, cost: best.cost };
  }
}
