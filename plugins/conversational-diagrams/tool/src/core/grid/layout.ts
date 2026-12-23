import { SpecError, type GridSpec, type GridNode } from "../spec.ts";

export const NODE_W = 168;
export const NODE_H = 62;
export const SLOT_GAP = 14;
export const LANE_PAD = 12;
export const MIN_GAP = 46;
export const MIN_GUTTER = 2 * LANE_PAD + 14;

export interface Box {
  id: string;
  u: number;
  v: number;
  su: number;
  sv: number;
  rank: number;
  lane0: number;
  lane1: number;
}

export interface Geometry {
  boxes: Map<string, Box>;
  rankU: [number, number][];
  laneV: [number, number][];
  gapU: [number, number][];
  gutV: [number, number][];
  extentU: number;
  extentV: number;
}

export interface Sizing {
  gaps: number[];
  gutters: number[];
}

export type CellOrder = Map<string, string[]>;

export const cellKey = (lane: number, rank: number) => `${lane}:${rank}`;

export function initialCells(spec: GridSpec): CellOrder {
  const cells: CellOrder = new Map();
  for (const n of [...spec.nodes].sort((a, b) => a.order - b.order)) {
    if (n.span > 1) continue;
    const k = cellKey(n.lane, n.rank);
    cells.set(k, [...(cells.get(k) ?? []), n.id]);
  }
  for (const n of spec.nodes)
    if (n.span > 1)
      for (let l = n.lane; l < n.lane + n.span; l++) {
        const other = cells.get(cellKey(l, n.rank));
        if (other?.length) throw new SpecError([`nodes.${n.id}: spans a cell that also holds ${other.join(", ")}; move one of them`]);
      }
  return cells;
}

export function laneSlots(spec: GridSpec, cells: CellOrder): number[] {
  const K = spec.lanes.items.length;
  const slots = Array.from({ length: K }, (_, l) => {
    let m = 1;
    for (let r = 0; r < spec.ranks.items.length; r++) m = Math.max(m, cells.get(cellKey(l, r))?.length ?? 0);
    return m;
  });
  if (spec.fit === "equal") {
    const m = Math.max(...slots);
    return slots.map(() => m);
  }
  return slots;
}

export function geometry(spec: GridSpec, cells: CellOrder, sizing: Sizing): Geometry {
  const down = spec.flow === "down";
  const su = down ? NODE_H : NODE_W;
  const svN = down ? NODE_W : NODE_H;
  const R = spec.ranks.items.length;
  const K = spec.lanes.items.length;
  const slots = laneSlots(spec, cells);

  const gapU: [number, number][] = [];
  const rankU: [number, number][] = [];
  let u = 0;
  for (let r = 0; r <= R; r++) {
    gapU.push([u, u + sizing.gaps[r]]);
    u += sizing.gaps[r];
    if (r < R) {
      rankU.push([u, u + su]);
      u += su;
    }
  }
  const gutV: [number, number][] = [];
  const laneV: [number, number][] = [];
  let v = 0;
  for (let k = 0; k <= K; k++) {
    gutV.push([v, v + sizing.gutters[k]]);
    v += sizing.gutters[k];
    if (k < K) {
      const w = slots[k] * svN + (slots[k] - 1) * SLOT_GAP;
      laneV.push([v, v + w]);
      v += w;
    }
  }
  const boxes = new Map<string, Box>();
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  for (const [key, ids] of cells) {
    const [l, r] = key.split(":").map(Number);
    const [v0, v1] = laneV[l];
    const total = ids.length * svN + (ids.length - 1) * SLOT_GAP;
    let vv = v0 + (v1 - v0 - total) / 2;
    for (const id of ids) {
      const n = byId.get(id)!;
      boxes.set(id, { id, u: rankU[r][0], v: vv, su, sv: svN, rank: r, lane0: l, lane1: l });
      vv += svN + SLOT_GAP;
      void n;
    }
  }
  for (const n of spec.nodes as GridNode[])
    if (n.span > 1) {
      const v0 = laneV[n.lane][0];
      const v1 = laneV[n.lane + n.span - 1][1];
      boxes.set(n.id, { id: n.id, u: rankU[n.rank][0], v: v0, su, sv: v1 - v0, rank: n.rank, lane0: n.lane, lane1: n.lane + n.span - 1 });
    }
  return { boxes, rankU, laneV, gapU, gutV, extentU: u, extentV: v };
}

export function barycenter(spec: GridSpec, cells: CellOrder, g: Geometry): CellOrder {
  const nbr = new Map<string, string[]>();
  for (const e of spec.edges) {
    nbr.set(e.to, [...(nbr.get(e.to) ?? []), e.from]);
    nbr.set(e.from, [...(nbr.get(e.from) ?? []), e.to]);
  }
  const center = (id: string) => {
    const b = g.boxes.get(id)!;
    return b.v + b.sv / 2;
  };
  const out: CellOrder = new Map();
  for (const [key, ids] of cells) {
    if (ids.length < 2) {
      out.set(key, ids);
      continue;
    }
    const scored = ids.map((id, i) => {
      const ns = (nbr.get(id) ?? []).filter((x) => !ids.includes(x));
      const sameCell = (nbr.get(id) ?? []).filter((x) => ids.includes(x));
      if (!ns.length && sameCell.length) return { id, s: center(sameCell[0]) + 0.5, i };
      return { id, s: ns.length ? ns.reduce((a, x) => a + center(x), 0) / ns.length : center(id), i };
    });
    scored.sort((a, b) => a.s - b.s || a.i - b.i);
    out.set(key, scored.map((x) => x.id));
  }
  return out;
}
