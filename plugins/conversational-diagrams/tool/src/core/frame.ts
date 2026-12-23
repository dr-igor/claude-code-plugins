import type { LegendEntry } from "./spec.ts";
import { C, FONT, MONO } from "./theme.ts";
import { esc, f1, textWidth, wrap } from "./text.ts";

export const MARGIN = 32;

export interface Item {
  swatch: (x: number, y: number) => string;
  sw: number;
  label: string;
}

export function markerFor(color: string): string {
  return "arrowhead-" + color.replace(/[^0-9a-zA-Z]/g, "");
}
export function markerDefs(colors: Iterable<string>): string {
  const defs = [...new Set(colors)]
    .map(
      (c) =>
        `<marker id="${markerFor(c)}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" fill="${c}"/></marker>`,
    )
    .join("");
  return `<defs>${defs}</defs>`;
}

export function header(title: string, subtitle: string | undefined, x: number, width: number): { svg: string; height: number } {
  const lines = wrap(title, 20, width, { bold: true });
  let y = MARGIN + 18;
  const out: string[] = [];
  for (const l of lines) {
    out.push(`<text x="${x}" y="${y}" fill="${C.ink}" font-size="20" font-weight="700">${esc(l)}</text>`);
    y += 27;
  }
  if (subtitle) {
    for (const l of wrap(subtitle, 13, width)) {
      out.push(`<text x="${x}" y="${y - 3}" fill="${C.mute}" font-size="13">${esc(l)}</text>`);
      y += 19;
    }
  }
  return { svg: out.join("\n"), height: y - 4 };
}

export function legend(items: Item[], x: number, y: number, width: number): { svg: string; height: number } {
  if (!items.length) return { svg: "", height: 0 };
  const out: string[] = [`<line x1="${x}" x2="${x + width}" y1="${y}" y2="${y}" stroke="${C.grid}"/>`];
  let cx = x;
  let cy = y + 26;
  for (const it of items) {
    const w = it.sw + 8 + textWidth(it.label, 11) + 26;
    if (cx > x && cx + w > x + width) {
      cx = x;
      cy += 24;
    }
    out.push(it.swatch(cx, cy - 4));
    out.push(`<text x="${f1(cx + it.sw + 8)}" y="${cy}" fill="${C.mute}" font-size="11">${esc(it.label)}</text>`);
    cx += w;
  }
  return { svg: out.join("\n"), height: cy - y + 14 };
}

export function noteMarker(n: number, x: number, y: number, color: string = C.ink): string {
  return `<circle cx="${f1(x)}" cy="${f1(y)}" r="9" fill="${color}"/><text x="${f1(x)}" y="${f1(y + 3.8)}" fill="${C.bg}" font-size="10.5" font-weight="800" text-anchor="middle">${n}</text>`;
}

export function ledger(
  entries: { n: number; color: string; lead?: string; tail?: string; tailColor?: string; text: string }[],
  x: number,
  y: number,
  width: number,
  heading = "NOTES",
): { svg: string; height: number } {
  if (!entries.length) return { svg: "", height: 0 };
  const out: string[] = [`<text x="${x}" y="${y}" fill="${C.ink}" font-size="11" font-weight="700" letter-spacing="1.2">${heading}</text>`];
  let cy = y + 26;
  for (const e of entries) {
    out.push(noteMarker(e.n, x + 9, cy - 4, e.color));
    let ty = cy;
    if (e.lead) {
      out.push(
        `<text x="${x + 26}" y="${ty}" fill="${C.ink}" font-size="12" font-weight="600">${esc(e.lead)}${e.tail ? `<tspan fill="${e.tailColor ?? C.mute}" font-weight="700"> ${esc(e.tail)}</tspan>` : ""}</text>`,
      );
      ty += 17;
    }
    for (const l of wrap(e.text, 11.5, width - 26)) {
      out.push(`<text x="${x + 26}" y="${ty}" fill="${C.mute}" font-size="11.5">${esc(l)}</text>`);
      ty += 16;
    }
    cy = ty + 12;
  }
  return { svg: out.join("\n"), height: cy - y };
}

export function svgOpen(w: number, h: number, extra = ""): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w)}" height="${Math.ceil(h)}" viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(h)}" font-family="${esc(FONT)}"${extra}>\n<rect width="100%" height="100%" fill="${C.bg}"/>`;
}

export function legendItems(entries: LegendEntry[]): Item[] {
  return entries.map((e) => {
    const color = e.swatch === "focus" ? C.accent : (e.color ?? C.mute);
    if (e.swatch === "text") return { sw: 0, label: e.label, swatch: () => "" };
    if (e.swatch === "node" || e.swatch === "focus") return { sw: 22, label: e.label, swatch: (x, y) => `<rect x="${x}" y="${y - 7}" width="22" height="14" rx="3" fill="${C.node}" stroke="${color}"/>` };
    return { sw: 36, label: e.label, swatch: (x, y) => `<path d="M${x},${y}h36" stroke="${color}" stroke-width="1.3"${e.swatch === "dashed" ? ` stroke-dasharray="5 4"` : ""}/>` };
  });
}

export function lintLegend(entries: LegendEntry[], drawing: string): string[] {
  const d = drawing.toLowerCase();
  return entries.filter((e) => e.color && !d.includes(e.color.toLowerCase())).map((e) => `legend: '${e.label}' is ${e.color}, but nothing in the diagram is drawn in that color`);
}

export interface Drawing {
  svg: string;
  x0: number;
  y0: number;
  w: number;
  h: number;
  legend: Item[];
  warnings: string[];
}

export function compose(spec: { type: string; title: string; subtitle?: string; notes: string[]; legend: Record<string, string>; legendEntries: LegendEntry[] }, d: Drawing, minW = 560): { svg: string; warnings: string[] } {
  const contentW = Math.max(d.w, minW);
  const head = header(spec.title, spec.subtitle, MARGIN, contentW);
  const out = [head.svg, `<g transform="translate(${f1(MARGIN - d.x0)},${f1(head.height + 20 - d.y0)})">`, d.svg, "</g>"];
  let H = head.height + 20 + d.h;
  if (spec.notes.length) {
    const L = ledger(spec.notes.map((text, i) => ({ n: i + 1, color: C.ink, text })), MARGIN, H + 34, contentW, (spec.legend.notes ?? "NOTES").toUpperCase());
    out.push(L.svg);
    H += 34 + L.height;
  }
  const lg = legend([...d.legend, ...legendItems(spec.legendEntries)], MARGIN, H + 20, contentW);
  out.push(lg.svg);
  H += 20 + lg.height + MARGIN - 8;
  return { svg: [svgOpen(MARGIN * 2 + contentW, H, ` data-diagram="${esc(spec.type)}"`), ...out, "</svg>"].join("\n"), warnings: [...d.warnings, ...lintLegend(spec.legendEntries, d.svg)] };
}

export { MONO };
