import { INTER_TABLE, MONO_TABLE } from "./fonts.ts";

const CODES = [...Array.from({ length: 95 }, (_, i) => 0x20 + i), ...Array.from({ length: 96 }, (_, i) => 0xa0 + i)];
function decode(packed: string): Map<number, number> {
  const m = new Map<number, number>();
  CODES.forEach((c, i) => m.set(c, parseInt(packed.slice(i * 2, i * 2 + 2), 36)));
  return m;
}
function face(t: { regular: string; bold: string }) {
  const regular = decode(t.regular);
  const bold = decode(t.bold);
  const az = [..."abcdefghijklmnopqrstuvwxyz"].map((c) => regular.get(c.codePointAt(0)!)!);
  return { regular, bold, fallback: az.reduce((a, b) => a + b, 0) / az.length };
}
const FACES = { sans: face(INTER_TABLE), mono: face(MONO_TABLE) };

export interface Measure {
  bold?: boolean;
  weight?: number;
  mono?: boolean;
  spacing?: number;
}

export function textWidth(s: string, size: number, opts: Measure = {}): number {
  const f = opts.mono ? FACES.mono : FACES.sans;
  const t = Math.min(1, Math.max(0, ((opts.weight ?? (opts.bold ? 700 : 400)) - 400) / 300));
  let w = 0;
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    const r = f.regular.get(c) ?? f.fallback;
    const b = f.bold.get(c) ?? f.fallback;
    w += r + (b - r) * t;
    n++;
  }
  return (w / 1000) * size + (opts.spacing ?? 0) * n;
}

export function wrap(s: string, size: number, maxW: number, opts: Measure = {}): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (textWidth(t, size, opts) <= maxW || !cur) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function fit(s: string, size: number, maxW: number, opts: { bold?: boolean; mono?: boolean } = {}): string {
  if (textWidth(s, size, opts) <= maxW) return s;
  let t = s;
  while (t.length > 1 && textWidth(t + "…", size, opts) > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

export function esc(s: string | number): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
