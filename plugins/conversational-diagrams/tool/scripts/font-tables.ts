import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CODES = [...Array.from({ length: 95 }, (_, i) => 0x20 + i), ...Array.from({ length: 96 }, (_, i) => 0xa0 + i)];
const SOFT_HYPHEN = 0xad;

function read(path: string) {
  const b = readFileSync(path);
  const tables = new Map<string, number>();
  for (let i = 0; i < b.readUInt16BE(4); i++) tables.set(b.toString("latin1", 12 + i * 16, 16 + i * 16), b.readUInt32BE(12 + i * 16 + 8));
  const at = (t: string) => {
    const o = tables.get(t);
    if (o === undefined) throw new Error(`${path}: no '${t}' table`);
    return o;
  };
  const em = b.readUInt16BE(at("head") + 18);
  const hhea = at("hhea");
  const metrics = b.readUInt16BE(hhea + 34);
  const milli = (v: number) => Math.round((v * 1000) / em);
  const advance = (glyph: number) => milli(b.readUInt16BE(at("hmtx") + Math.min(glyph, metrics - 1) * 4));

  const cmap = at("cmap");
  let sub = -1;
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const o = cmap + b.readUInt32BE(cmap + 4 + i * 8 + 4);
    if (b.readUInt16BE(o) === 4) sub = o;
  }
  if (sub < 0) throw new Error(`${path}: no format 4 cmap`);
  const seg = b.readUInt16BE(sub + 6);
  const glyph = (code: number) => {
    for (let s = 0; s < seg; s += 2) {
      if (b.readUInt16BE(sub + 14 + s) < code) continue;
      const start = b.readUInt16BE(sub + 16 + seg + s);
      if (start > code) return 0;
      const delta = b.readUInt16BE(sub + 16 + 2 * seg + s);
      const ro = sub + 16 + 3 * seg + s;
      const range = b.readUInt16BE(ro);
      if (!range) return (code + delta) & 0xffff;
      const g = b.readUInt16BE(ro + range + (code - start) * 2);
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
  const widths = CODES.map((c) => (c === SOFT_HYPHEN ? 0 : advance(glyph(c))).toString(36).padStart(2, "0")).join("");
  return { ascent: milli(b.readInt16BE(hhea + 4)), descent: -milli(b.readInt16BE(hhea + 6)), lineGap: milli(b.readInt16BE(hhea + 8)), widths };
}

function table(family: string, regular: string, bold: string) {
  const r = read(regular);
  return { format: 1, family, ascent: r.ascent, descent: r.descent, lineGap: r.lineGap, regular: r.widths, bold: read(bold).widths };
}

const [inter, mono] = process.argv.slice(2);
if (!inter || !mono) {
  console.error("usage: font-tables.ts <dir with Inter-Regular.otf, Inter-Bold.otf> <dir with JetBrainsMono-Regular.ttf, JetBrainsMono-Bold.ttf>");
  process.exit(2);
}
const out = new URL("../src/core/fonts.ts", import.meta.url);
const put = (src: string, name: string, t: object) => src.replace(new RegExp(`${name} = .*? as const`), () => `${name} = ${JSON.stringify(t)} as const`);
let src = readFileSync(out, "utf8");
src = put(src, "INTER_TABLE", table("inter", join(inter, "Inter-Regular.otf"), join(inter, "Inter-Bold.otf")));
src = put(src, "MONO_TABLE", table("jetbrains mono", join(mono, "JetBrainsMono-Regular.ttf"), join(mono, "JetBrainsMono-Bold.ttf")));
writeFileSync(out, src);
