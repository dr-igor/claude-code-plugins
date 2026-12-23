import { f1 } from "../text.ts";

export interface XY {
  x: number;
  y: number;
}
export interface Hop {
  seg: number;
  at: number;
}

const CORNER = 8;
const HOP_R = 4.5;

const horiz = (a: XY, b: XY) => Math.abs(a.y - b.y) < 0.01;

export function findHops(polys: { pts: XY[]; weight: number }[]): Hop[][] {
  const hops: Hop[][] = polys.map(() => []);
  const clear = CORNER + HOP_R + 2;
  for (let i = 0; i < polys.length; i++)
    for (let j = 0; j < polys.length; j++) {
      if (i === j) continue;
      const A = polys[i].pts;
      const Bp = polys[j].pts;
      for (let s = 0; s + 1 < A.length; s++) {
        const a0 = A[s];
        const a1 = A[s + 1];
        if (!horiz(a0, a1)) continue;
        const y = a0.y;
        const [xl, xh] = [Math.min(a0.x, a1.x), Math.max(a0.x, a1.x)];
        for (let t = 0; t + 1 < Bp.length; t++) {
          const b0 = Bp[t];
          const b1 = Bp[t + 1];
          if (horiz(b0, b1)) continue;
          const x = b0.x;
          const [yl, yh] = [Math.min(b0.y, b1.y), Math.max(b0.y, b1.y)];
          if (x > xl + clear && x < xh - clear && y > yl + clear && y < yh - clear) {
            if (polys[i].weight <= polys[j].weight) hops[i].push({ seg: s, at: x });
            else hops[j].push({ seg: t, at: y });
          }
        }
      }
    }
  return hops.map((h) => h.filter((x, k) => h.findIndex((y) => y.seg === x.seg && Math.abs(y.at - x.at) < 0.5) === k));
}

export function pathD(pts: XY[], hops: Hop[] = []): string {
  const n = pts.length;
  const radius: number[] = pts.map((p, i) => {
    if (i === 0 || i === n - 1) return 0;
    const l1 = Math.abs(p.x - pts[i - 1].x) + Math.abs(p.y - pts[i - 1].y);
    const l2 = Math.abs(pts[i + 1].x - p.x) + Math.abs(pts[i + 1].y - p.y);
    return Math.min(CORNER, l1 / 2, l2 / 2);
  });
  let d = `M${f1(pts[0].x)},${f1(pts[0].y)}`;
  for (let s = 0; s + 1 < n; s++) {
    const a = pts[s];
    const b = pts[s + 1];
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y) || 1;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const h = horiz(a, b);
    const dir = h ? Math.sign(b.x - a.x) : Math.sign(b.y - a.y);
    const mine = hops
      .filter((x) => x.seg === s)
      .map((x) => x.at)
      .sort((p, q) => (p - q) * dir);
    for (const at of mine) {
      const p0 = h ? { x: at - dir * HOP_R, y: a.y } : { x: a.x, y: at - dir * HOP_R };
      const p1 = h ? { x: at + dir * HOP_R, y: a.y } : { x: a.x, y: at + dir * HOP_R };
      d += ` L${f1(p0.x)},${f1(p0.y)} A${HOP_R},${HOP_R} 0 0,${dir > 0 ? 1 : 0} ${f1(p1.x)},${f1(p1.y)}`;
    }
    const r = radius[s + 1];
    const end = { x: b.x - ux * r, y: b.y - uy * r };
    d += ` L${f1(end.x)},${f1(end.y)}`;
    if (r > 0) {
      const c = pts[s + 2];
      const l2 = Math.abs(c.x - b.x) + Math.abs(c.y - b.y) || 1;
      d += ` Q${f1(b.x)},${f1(b.y)} ${f1(b.x + ((c.x - b.x) / l2) * r)},${f1(b.y + ((c.y - b.y) / l2) * r)}`;
    }
  }
  return d;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const hit = (a: Rect, b: Rect, m = 2) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

export function placeLabel(pts: XY[], w: number, h: number, boxes: Rect[], placed: Rect[], first: XY[] = []): XY & { clash?: boolean } {
  const segs = pts.slice(0, -1).map((a, s) => ({ a, b: pts[s + 1], len: Math.abs(pts[s + 1].x - a.x) + Math.abs(pts[s + 1].y - a.y) }));
  const ok = (c: XY) => {
    const r = { x: c.x - w / 2, y: c.y - h / 2, w, h };
    return !boxes.some((b) => hit(r, b)) && !placed.some((p) => hit(r, p, 1));
  };
  const cands: XY[] = [...first];
  for (const sg of [...segs].sort((p, q) => q.len - p.len)) {
    const horizontal = Math.abs(sg.a.y - sg.b.y) < 0.01;
    if (sg.len < (horizontal ? w : h) + 10) continue;
    const mid = { x: (sg.a.x + sg.b.x) / 2, y: (sg.a.y + sg.b.y) / 2 };
    cands.push(mid);
    for (const f of [0.3, 0.7, 0.2, 0.8]) cands.push({ x: sg.a.x + (sg.b.x - sg.a.x) * f, y: sg.a.y + (sg.b.y - sg.a.y) * f });
  }
  for (const sg of segs) {
    const horizontal = Math.abs(sg.a.y - sg.b.y) < 0.01;
    const mid = { x: (sg.a.x + sg.b.x) / 2, y: (sg.a.y + sg.b.y) / 2 };
    if (horizontal) cands.push({ x: mid.x, y: mid.y - h / 2 - 3 }, { x: mid.x, y: mid.y + h / 2 + 3 });
    else cands.push({ x: mid.x + w / 2 + 4, y: mid.y }, { x: mid.x - w / 2 - 4, y: mid.y });
  }
  for (const c of cands) if (ok(c)) return c;
  const longest = segs.reduce((p, q) => (q.len > p.len ? q : p));
  return { x: (longest.a.x + longest.b.x) / 2, y: (longest.a.y + longest.b.y) / 2, clash: true };
}
