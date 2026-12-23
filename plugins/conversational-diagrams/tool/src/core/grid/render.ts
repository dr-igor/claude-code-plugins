import type { GridSpec, GridNode, GridEdge } from "../spec.ts";
import { C, MONO, PALETTE, edgeStyle, type StatusStyle } from "../theme.ts";
import { esc, f1, fit, textWidth } from "../text.ts";
import { MARGIN, header, legend, ledger, markerDefs, markerFor, noteMarker, svgOpen, type Item } from "../frame.ts";
import { LANE_PAD, MIN_GAP, MIN_GUTTER, barycenter, geometry, initialCells, type Geometry, type Sizing } from "./layout.ts";
import { channelSize, route, type RouteResult } from "./route.ts";
import { findHops, pathD, placeLabel, type Rect, type XY } from "./path.ts";

const NEUTRAL: StatusStyle = { color: "#46505f", label: "" };
const DASHED = "4 3";
const CHIP_COLORS = [PALETTE.blue, PALETTE.teal, PALETTE.purple, PALETTE.amber, PALETTE.green, PALETTE.red, PALETTE.light];

function layoutAndRoute(spec: GridSpec): { g: Geometry; r: RouteResult } {
  const R = spec.ranks.items.length;
  const K = spec.lanes.items.length;
  const sizing: Sizing = {
    gaps: Array.from({ length: R + 1 }, (_, i) => (i === 0 ? 26 : i === R ? 22 : MIN_GAP)),
    gutters: Array.from({ length: K + 1 }, (_, i) => (i === 0 || i === K ? LANE_PAD + 10 : MIN_GUTTER)),
  };
  if (spec.flow === "right") {
    const rank = new Map(spec.nodes.map((n) => [n.id, n.rank]));
    for (const e of spec.edges) {
      if (!e.label) continue;
      const a = rank.get(e.from)!;
      const b = rank.get(e.to)!;
      if (Math.abs(a - b) !== 1) continue;
      const gi = Math.min(a, b) + 1;
      sizing.gaps[gi] = Math.max(sizing.gaps[gi], textWidth(e.label, 9.5, { mono: true }) + 8 + 40);
    }
  }
  let cells = initialCells(spec);
  let g = geometry(spec, cells, sizing);
  cells = barycenter(spec, cells, g);
  g = geometry(spec, cells, sizing);
  if (spec.flow === "down") {
    for (const e of spec.edges) {
      const a = g.boxes.get(e.from)!;
      const b = g.boxes.get(e.to)!;
      if (!e.label || a.rank !== b.rank || a.lane0 === b.lane0) continue;
      const [l, r] = a.v < b.v ? [a, b] : [b, a];
      if (r.lane0 !== l.lane1 + 1) continue;
      const short = textWidth(e.label, 9.5, { mono: true }) + 8 + 28 - (r.v - l.v - l.sv);
      if (short > 0) {
        sizing.gutters[r.lane0] += short;
        g = geometry(spec, cells, sizing);
      }
    }
  }
  let r = route(spec, g);
  for (let pass = 0; pass < 2; pass++) {
    const next: Sizing = {
      gaps: sizing.gaps.map((m, i) => (r.gapLevels[i] ? Math.max(m, channelSize(r.gapLevels[i], m)) : m)),
      gutters: sizing.gutters.map((m, i) => (r.gutLevels[i] ? Math.max(m, channelSize(r.gutLevels[i], m) + 2 * LANE_PAD) : m)),
    };
    if (next.gaps.every((x, i) => x === sizing.gaps[i]) && next.gutters.every((x, i) => x === sizing.gutters[i])) break;
    sizing.gaps = next.gaps;
    sizing.gutters = next.gutters;
    g = geometry(spec, cells, sizing);
    r = route(spec, g);
  }
  return { g, r };
}

export function renderGrid(spec: GridSpec): { svg: string; warnings: string[] } {
  const down = spec.flow === "down";
  const { g, r } = layoutAndRoute(spec);
  const st = (n: GridNode) => (n.status ? spec.statuses[n.status] : NEUTRAL);
  const byId = new Map(spec.nodes.map((n) => [n.id, n]));
  const notes = spec.nodes.filter((n) => n.note);
  const noteNo = new Map(notes.map((n, i) => [n.id, i + 1]));
  const hasDone = spec.nodes.some((n) => n.status === "done");

  const rankLabelW = Math.max(textWidth(spec.ranks.name ?? "", 10, { spacing: 1 }), ...spec.ranks.items.map((t) => textWidth(t, down ? 11 : 11, { bold: true, spacing: 1 }))) + 26;
  const laneLabelW = down ? 0 : Math.max(...spec.lanes.items.map((t) => textWidth(t, 12, { bold: true, spacing: 1.2 })), ...Object.values(spec.lanes.sub).map((s) => textWidth(s, 11))) + 34;
  const laneHeadH = down ? 34 : 26;
  const gridW = down ? g.extentV : g.extentU;
  const gridH = down ? g.extentU : g.extentV;
  const hasLedger = notes.length + spec.notes.length > 0;
  const ledgerW = hasLedger ? 300 : 0;
  const ox0 = MARGIN + (down ? rankLabelW : laneLabelW);
  const contentW = Math.max(ox0 - MARGIN + gridW + (ledgerW ? 40 + ledgerW : 0), 560);
  const head = header(spec.title, spec.subtitle, MARGIN, contentW);
  const ox = ox0;
  const oy = head.height + 18 + laneHeadH;
  const S = (u: number, v: number): XY => (down ? { x: ox + v, y: oy + u } : { x: ox + u, y: oy + v });

  const out: string[] = [];
  const colors = new Set<string>([C.mute, C.accent]);

  spec.lanes.items.forEach((name, k) => {
    const [v0, v1] = g.laneV[k];
    const nodesIn = spec.nodes.filter((n) => n.lane <= k && k < n.lane + n.span && n.span === 1);
    const done = nodesIn.filter((n) => n.status === "done").length;
    if (down) {
      const x = ox + v0;
      const w = v1 - v0;
      out.push(`<rect x="${f1(x - LANE_PAD)}" y="${f1(oy - laneHeadH - 4)}" width="${f1(w + 2 * LANE_PAD)}" height="${f1(gridH + laneHeadH + 4)}" rx="8" fill="${C.lane}"/>`);
      out.push(`<text x="${f1(x)}" y="${f1(oy - laneHeadH + 14)}" fill="${C.ink}" font-size="12" font-weight="700" letter-spacing="1.2">${esc(fit(name, 12, w - 50, { bold: true }))}</text>`);
      const sub = spec.lanes.sub[name] ?? (hasDone && nodesIn.length ? `${done}/${nodesIn.length} done` : "");
      if (sub) out.push(`<text x="${f1(x + w)}" y="${f1(oy - laneHeadH + 14)}" fill="${C.mute}" font-size="11" text-anchor="end">${esc(sub)}</text>`);
      if (hasDone && nodesIn.length) {
        out.push(`<rect x="${f1(x)}" y="${f1(oy - laneHeadH + 21)}" width="${f1(w)}" height="3" rx="1.5" fill="${C.grid}"/>`);
        out.push(`<rect x="${f1(x)}" y="${f1(oy - laneHeadH + 21)}" width="${f1((w * done) / nodesIn.length)}" height="3" rx="1.5" fill="${PALETTE.gray}"/>`);
      }
    } else {
      const y = oy + v0;
      const h = v1 - v0;
      out.push(`<rect x="${MARGIN}" y="${f1(y - LANE_PAD)}" width="${f1(laneLabelW + gridW)}" height="${f1(h + 2 * LANE_PAD)}" rx="8" fill="${C.lane}"/>`);
      out.push(`<text x="${MARGIN + 14}" y="${f1(y + h / 2 + (spec.lanes.sub[name] ? -2 : 4))}" fill="${C.ink}" font-size="12" font-weight="700" letter-spacing="1.2">${esc(name)}</text>`);
      if (spec.lanes.sub[name]) out.push(`<text x="${MARGIN + 14}" y="${f1(y + h / 2 + 14)}" fill="${C.mute}" font-size="11">${esc(spec.lanes.sub[name])}</text>`);
    }
  });
  spec.ranks.items.forEach((name, i) => {
    const [u0, u1] = g.rankU[i];
    const c = S((u0 + u1) / 2, 0);
    if (down) out.push(`<text x="${f1(ox - LANE_PAD - 12)}" y="${f1(c.y + 4)}" fill="${C.faint}" font-size="11" font-weight="700" letter-spacing="1" text-anchor="end">${esc(name)}</text>`);
    else out.push(`<text x="${f1(c.x)}" y="${f1(oy - LANE_PAD - 10)}" fill="${C.faint}" font-size="11" font-weight="700" letter-spacing="1" text-anchor="middle">${esc(name)}</text>`);
  });
  if (spec.ranks.name) {
    if (down) out.push(`<text x="${f1(ox - LANE_PAD - 12)}" y="${f1(oy - laneHeadH + 14)}" fill="${C.faint}" font-size="10" letter-spacing="1" text-anchor="end">${esc(spec.ranks.name)} ↓</text>`);
    else out.push(`<text x="${MARGIN + 14}" y="${f1(oy - LANE_PAD - 10)}" fill="${C.faint}" font-size="10" letter-spacing="1">${esc(spec.ranks.name)} →</text>`);
  }
  if (spec.lanes.name && !down) {
  }

  const weight = (e: GridEdge) => (e.kind === "focus" ? 4 : e.status && spec.statuses[e.status]?.strong ? 3 : e.kind === "dashed" ? 1 : e.status && spec.statuses[e.status]?.dim ? 0 : 2);
  const screen = r.routes.map((x) => ({ edge: x.edge, pts: x.pts.map((p) => S(p.u, p.v)), weight: weight(x.edge) }));
  const hops = findHops(screen);
  const drawOrder = screen.map((s, i) => i).sort((a, b) => screen[a].weight - screen[b].weight);
  const labels: string[] = [];
  const obstacles: Rect[] = [...g.boxes.values()].map((b) => {
    const p = S(b.u, b.v);
    return { x: p.x, y: p.y, w: down ? b.sv : b.su, h: down ? b.su : b.sv };
  });
  const outside = (i: number, w: number): XY[] => {
    const { edge: e, pts } = screen[i];
    const twin = screen.find((s, j) => j !== i && [s.edge.from, s.edge.to].sort().join() === [e.from, e.to].sort().join());
    if (!twin || pts.length !== 2 || twin.pts.length !== 2 || Math.abs(pts[0].x - pts[1].x) > 0.5) return [];
    return [{ x: pts[0].x + Math.sign(pts[0].x - twin.pts[0].x) * (w / 2 + 5), y: (pts[0].y + pts[1].y) / 2 }];
  };
  const placed: Rect[] = [];
  const warnings: string[] = [];
  for (const i of drawOrder) {
    const { edge: e, pts } = screen[i];
    const es = edgeStyle(e.status, spec.statuses);
    let color = es.color;
    let width = es.width;
    let dash = es.dash;
    let op = es.opacity;
    if (e.kind === "dashed") dash = DASHED;
    if (e.kind === "focus") [color, width, op] = [C.accent, 2.6, 1];
    colors.add(color);
    out.push(`<path d="${pathD(pts, hops[i])}" fill="none" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""} opacity="${op}" marker-end="url(#${markerFor(color)})" data-edge="${esc(e.from)}>${esc(e.to)}"/>`);
    if (e.label) {
      const w = textWidth(e.label, 9.5, { mono: true }) + 8;
      const spot = placeLabel(pts, w, 14, obstacles, placed, outside(i, w));
      if (spot.clash) warnings.push(`${e.from} → ${e.to}: no clear spot for the label '${e.label}'; shorten it, move one of the nodes to another ${down ? "row" : "column"}, or say it in a node's note`);
      placed.push({ x: spot.x - w / 2, y: spot.y - 7, w, h: 14 });
      labels.push(`<rect x="${f1(spot.x - w / 2)}" y="${f1(spot.y - 7)}" width="${f1(w)}" height="14" rx="3" fill="${C.bg}"/><text x="${f1(spot.x)}" y="${f1(spot.y + 3.3)}" fill="${color === C.mute ? C.ink : color}" font-size="9.5" font-family="${esc(MONO)}" text-anchor="middle">${esc(e.label)}</text>`);
    }
  }
  out.push(...labels);

  const chipColor = new Map<string, string>();
  for (const n of spec.nodes) for (const c of n.chips ?? []) if (c && !chipColor.has(c)) chipColor.set(c, CHIP_COLORS[chipColor.size % CHIP_COLORS.length]);
  for (const n of spec.nodes) {
    const b = g.boxes.get(n.id)!;
    const p = S(b.u, b.v);
    const w = down ? b.sv : b.su;
    const h = down ? b.su : b.sv;
    out.push(drawNode(n, st(n), p.x, p.y, w, h, spec, noteNo.get(n.id), chipColor));
  }

  let H = oy + gridH;
  const gridRight = ox + gridW;
  if (hasLedger) {
    const L = ledger(
      [
        ...notes.map((n) => ({ n: noteNo.get(n.id)!, color: n.status ? st(n).color : C.ink, lead: n.title, tail: n.status ? st(n).label : undefined, tailColor: st(n).color, text: n.note! })),
        ...spec.notes.map((text, i) => ({ n: notes.length + i + 1, color: C.ink, text })),
      ],
      gridRight + 40,
      oy - laneHeadH + 14,
      ledgerW,
      (spec.legend.notes ?? "NOTES").toUpperCase(),
    );
    out.push(L.svg);
    H = Math.max(H, oy - laneHeadH + L.height);
  }
  const W = MARGIN + contentW + MARGIN;
  const items = legendItems(spec, chipColor);
  const lg = legend(items, MARGIN, H + 22, W - 2 * MARGIN);
  out.push(lg.svg);
  H += 22 + lg.height + MARGIN - 8;

  return { svg: [svgOpen(W, H, ` data-diagram="grid"`), markerDefs(colors), head.svg, ...out, "</svg>"].join("\n"), warnings };
}

function drawNode(n: GridNode, s: StatusStyle, x: number, y: number, w: number, h: number, spec: GridSpec, note: number | undefined, chipColor: Map<string, string>): string {
  const o: string[] = [`<g data-node="${esc(n.id)}">`];
  const focus = spec.focusNodes.has(n.id);
  const stroke = focus ? C.accent : s.color;
  const sw = focus ? 2.2 : s.strong ? 1.6 : 1;
  const fill = s.hollow ? "none" : s.dim ? C.nodeDim : C.node;
  o.push(`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}/>`);
  if (n.status && !s.hollow) o.push(`<rect x="${f1(x)}" y="${f1(y + 8)}" width="3.5" height="${f1(h - 16)}" rx="1.5" fill="${s.color}"/>`);
  const right = x + w - 12;
  let rx = right;
  if (n.owner) {
    const bx = x + w - 16;
    const by = y + 16;
    if (n.owner === "?") o.push(`<circle cx="${f1(bx)}" cy="${f1(by)}" r="9.5" fill="none" stroke="${PALETTE.red}" stroke-dasharray="2 2"/><text x="${f1(bx)}" y="${f1(by + 3.5)}" fill="${PALETTE.red}" font-size="10" font-weight="700" text-anchor="middle">?</text>`);
    else o.push(`<circle cx="${f1(bx)}" cy="${f1(by)}" r="10" fill="${C.badge}"/><text x="${f1(bx)}" y="${f1(by + 3.3)}" fill="${C.ink}" font-size="${n.owner.length > 2 ? 7.5 : 9}" font-weight="700" text-anchor="middle">${esc(n.owner.slice(0, 3))}</text>`);
    rx = bx - 14;
  }
  let tx = x + 12;
  if (/^[A-Z]{1,8}-?\d+$/.test(n.id)) {
    o.push(`<text x="${f1(tx)}" y="${f1(y + 17)}" fill="${C.faint}" font-size="10" font-family="${esc(MONO)}">${esc(n.id)}</text>`);
    tx += textWidth(n.id, 10, { mono: true }) + 7;
  }
  if (n.tag) {
    o.push(`<text x="${f1(tx)}" y="${f1(y + 17)}" fill="${C.mute}" font-size="8.5" font-weight="700" letter-spacing=".8">${esc(n.tag.toUpperCase())}</text>`);
    tx += textWidth(n.tag.toUpperCase(), 8.5, { bold: true, spacing: 0.8 }) + 8;
  }
  if (n.status && n.status !== "same") {
    const lbl = ((s.glyph ? s.glyph + " " : "") + s.label).toUpperCase();
    o.push(`<text x="${f1(tx)}" y="${f1(y + 17)}" fill="${s.color}" font-size="8.5" font-weight="700" letter-spacing=".8">${esc(fit(lbl, 8.5, rx - tx, { bold: true }))}</text>`);
  }
  const tc = s.hollow || n.status === "removed" ? C.faint : s.dim ? C.mute : C.ink;
  o.push(`<text x="${f1(x + 12)}" y="${f1(y + 37)}" fill="${tc}" font-size="12.5" font-weight="600"${s.strike ? ' text-decoration="line-through"' : ""}>${esc(fit(n.title, 12.5, w - 24, { bold: true }))}</text>`);
  let bx = x + 12;
  const by = y + h - 11;
  if (n.pips !== undefined) {
    for (let k = 0; k < spec.pipsMax; k++) o.push(`<circle cx="${f1(bx + 2.4 + k * 8)}" cy="${f1(by - 3)}" r="2.4" fill="${k < n.pips ? C.mute : C.grid}"/>`);
    bx += spec.pipsMax * 8 + 6;
  }
  let br = x + w - 12;
  if (n.risk) {
    o.push(`<path d="M${f1(br - 12)},${f1(by + 1)} l6,-11 l6,11 z" fill="none" stroke="${PALETTE.red}" stroke-width="1.3"/><text x="${f1(br - 6)}" y="${f1(by - 0.5)}" fill="${PALETTE.red}" font-size="7.5" font-weight="800" text-anchor="middle">!</text>`);
    br -= 18;
  }
  if (n.badge) {
    const bw = textWidth(n.badge, 9.5, { bold: true }) + 10;
    o.push(`<rect x="${f1(br - bw)}" y="${f1(by - 10)}" width="${f1(bw)}" height="14" rx="7" fill="${C.badge}"/><text x="${f1(br - bw / 2)}" y="${f1(by + 0.5)}" fill="${C.ink}" font-size="9.5" font-weight="700" text-anchor="middle">${esc(n.badge)}</text>`);
    br -= bw + 6;
  }
  if (n.chips) {
    const chip = (t: string, at: number, anchorRight: boolean) => {
      const cw = textWidth(t.toUpperCase(), 8, { bold: true, spacing: 0.6 }) + 10;
      const cx = anchorRight ? at - cw : at;
      const c = chipColor.get(t)!;
      o.push(`<rect x="${f1(cx)}" y="${f1(by - 10)}" width="${f1(cw)}" height="13" rx="3" fill="none" stroke="${c}"/><text x="${f1(cx + cw / 2)}" y="${f1(by - 0.6)}" fill="${c}" font-size="8" font-weight="700" letter-spacing=".6" text-anchor="middle">${esc(t.toUpperCase())}</text>`);
      return cw;
    };
    if (n.chips[0]) bx += chip(n.chips[0], bx, false) + 6;
    if (n.chips[1]) br -= chip(n.chips[1], br, true) + 6;
  }
  if (n.sub) o.push(`<text x="${f1(bx)}" y="${f1(by)}" fill="${C.faint}" font-size="10" font-family="${esc(MONO)}">${esc(fit(n.sub, 10, br - bx, { mono: true }))}</text>`);
  if (note) o.push(noteMarker(note, x + 1, y + 1, n.status ? s.color : C.ink));
  o.push("</g>");
  return o.join("");
}

function legendItems(spec: GridSpec, chipColor: Map<string, string>): Item[] {
  const items: Item[] = [];
  const used = new Map<string, number>();
  for (const n of spec.nodes) if (n.status) used.set(n.status, (used.get(n.status) ?? 0) + 1);
  const edgeStatuses = new Set(spec.edges.map((e) => e.status).filter(Boolean) as string[]);
  for (const name of Object.keys(spec.statuses)) {
    if (!used.has(name) && !edgeStatuses.has(name)) continue;
    const s = spec.statuses[name];
    const withEdge = edgeStatuses.has(name);
    const label = spec.legend[name] ?? s.label;
    items.push({
      sw: withEdge ? 58 : 22,
      label: used.has(name) ? `${label} (${used.get(name)})` : label,
      swatch: (x, y) => {
        let svg = `<rect x="${x}" y="${y - 7}" width="22" height="14" rx="3" fill="${s.hollow ? "none" : s.dim ? C.nodeDim : C.node}" stroke="${s.color}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}/>`;
        if (!s.hollow) svg += `<rect x="${x}" y="${y - 5}" width="3" height="10" fill="${s.color}"/>`;
        if (withEdge) {
          const es = edgeStyle(name, spec.statuses);
          svg += `<path d="M${x + 28},${y} l28,0" stroke="${es.color}" stroke-width="${es.width}"${es.dash ? ` stroke-dasharray="${es.dash}"` : ""} marker-end="url(#${markerFor(es.color)})"/>`;
        }
        return svg;
      },
    });
  }
  const kinds = new Set(spec.edges.filter((e) => !e.status || e.kind !== "solid").map((e) => e.kind));
  const line = (color: string, width: number, dash?: string) => (x: number, y: number) =>
    `<path d="M${x},${y} l36,0" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""} marker-end="url(#${markerFor(color)})"/>`;
  if (kinds.has("solid") && spec.edges.some((e) => e.kind === "solid" && !e.status)) items.push({ sw: 36, label: spec.legend["->"] ?? "connects to", swatch: line(C.mute, 1.2) });
  if (kinds.has("dashed")) {
    const de = spec.edges.find((e) => e.kind === "dashed")!;
    items.push({ sw: 36, label: spec.legend["..>"] ?? "secondary link", swatch: line(de.status ? spec.statuses[de.status].color : C.mute, 1.4, DASHED) });
  }
  if (kinds.has("focus") || spec.focusNodes.size) items.push({ sw: 36, label: spec.legend.focus ?? spec.legend["=>"] ?? "focus", swatch: line(C.accent, 2.6) });
  const owners = spec.nodes.filter((n) => n.owner);
  if (owners.some((n) => n.owner !== "?"))
    items.push({ sw: 20, label: spec.legend.owner ?? "owner", swatch: (x, y) => `<circle cx="${x + 10}" cy="${y}" r="10" fill="${C.badge}"/><text x="${x + 10}" y="${y + 3.3}" fill="${C.ink}" font-size="9" font-weight="700" text-anchor="middle">AB</text>` });
  if (owners.some((n) => n.owner === "?"))
    items.push({ sw: 20, label: spec.legend.unassigned ?? "unassigned", swatch: (x, y) => `<circle cx="${x + 10}" cy="${y}" r="9.5" fill="none" stroke="${PALETTE.red}" stroke-dasharray="2 2"/><text x="${x + 10}" y="${y + 3.5}" fill="${PALETTE.red}" font-size="10" font-weight="700" text-anchor="middle">?</text>` });
  if (spec.nodes.some((n) => n.pips !== undefined))
    items.push({
      sw: spec.pipsMax * 8,
      label: spec.legend.pips ?? `estimate (1–${spec.pipsMax})`,
      swatch: (x, y) => Array.from({ length: spec.pipsMax }, (_, k) => `<circle cx="${x + 2.4 + k * 8}" cy="${y}" r="2.4" fill="${k < spec.pipsMax - 1 ? C.mute : C.grid}"/>`).join(""),
    });
  if (spec.nodes.some((n) => n.badge) && spec.legend.badge)
    items.push({ sw: 26, label: spec.legend.badge, swatch: (x, y) => `<rect x="${x}" y="${y - 7}" width="26" height="14" rx="7" fill="${C.badge}"/><text x="${x + 13}" y="${y + 3.5}" fill="${C.ink}" font-size="9.5" font-weight="700" text-anchor="middle">n</text>` });
  if (spec.nodes.some((n) => n.risk))
    items.push({ sw: 12, label: spec.legend.risk ?? "risk", swatch: (x, y) => `<path d="M${x},${y + 6} l6,-11 l6,11 z" fill="none" stroke="${PALETTE.red}" stroke-width="1.3"/>` });
  for (const [t, c] of chipColor) {
    const cw = textWidth(t.toUpperCase(), 8, { bold: true, spacing: 0.6 }) + 10;
    items.push({ sw: cw, label: spec.legend[t] ?? t.toLowerCase(), swatch: (x, y) => `<rect x="${x}" y="${y - 6.5}" width="${f1(cw)}" height="13" rx="3" fill="none" stroke="${c}"/><text x="${f1(x + cw / 2)}" y="${y + 3}" fill="${c}" font-size="8" font-weight="700" letter-spacing=".6" text-anchor="middle">${esc(t.toUpperCase())}</text>` });
  }
  if (spec.nodes.some((n) => n.chips) && spec.legend.chips) items.push({ sw: 0, label: spec.legend.chips, swatch: () => "" });
  return items;
}
