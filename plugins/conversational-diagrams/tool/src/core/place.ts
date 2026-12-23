export const UNIT = 8;

export interface Size {
  w: number;
  h: number;
}
export interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
}

const REL = ["below", "above", "right-of", "left-of"] as const;
type Rel = (typeof REL)[number];
interface Clause {
  rel: Rel | "at";
  ref?: string;
  gap?: number;
  x?: number;
  y?: number;
  edge?: string;
  ref2?: string;
  off: number;
}

export const units = (px: number) => Math.ceil(px / UNIT - 1e-6);

function parse(id: string, text: string, errs: string[], defGap: number): Clause[] {
  const out: Clause[] = [];
  for (const raw of text.split(";").map((s) => s.trim()).filter(Boolean)) {
    const [main, align] = raw.split(",").map((s) => s.trim());
    const t = main.split(/\s+/);
    if (t[0] === "at") {
      const x = Number(t[1]);
      const y = Number(t[2]);
      if (t.length !== 3 || !Number.isInteger(x) || !Number.isInteger(y)) {
        errs.push(`place.${id}: '${raw}': expected 'at X Y' in whole units (1 unit = ${UNIT} px)`);
        continue;
      }
      out.push({ rel: "at", x, y, off: 0 });
      continue;
    }
    if (!REL.includes(t[0] as Rel) || !t[1] || t.length > 3 || (t[2] !== undefined && !/^\d+$/.test(t[2]))) {
      errs.push(`place.${id}: '${raw}': expected 'at X Y' or '<below|above|right-of|left-of> <box> [gap units][, <edge>]'`);
      continue;
    }
    const c: Clause = { rel: t[0] as Rel, ref: t[1], gap: t[2] === undefined ? defGap : Number(t[2]), off: 0 };
    if (align) {
      const a = align.split(/\s+/);
      const vertical = c.rel === "below" || c.rel === "above";
      const allowed = vertical ? ["left", "right", "center"] : ["top", "bottom", "center"];
      if (!allowed.includes(a[0])) {
        errs.push(`place.${id}: '${raw}': align edge '${a[0]}' must be one of ${allowed.join("|")} for ${c.rel}`);
        continue;
      }
      c.edge = a[0];
      for (const tok of a.slice(1)) {
        if (/^[+-]\d+$/.test(tok)) c.off = Number(tok);
        else if (!c.ref2) c.ref2 = tok;
        else errs.push(`place.${id}: '${raw}': unexpected '${tok}' after the align edge`);
      }
    }
    out.push(c);
  }
  if (!out.length && !errs.length) errs.push(`place.${id}: empty placement`);
  return out;
}

export function resolve(place: Record<string, string>, sizes: Map<string, Size>, defGap: number): { boxes: Map<string, Placed>; errs: string[] } {
  const errs: string[] = [];
  const clauses = new Map<string, Clause[]>();
  for (const [id, text] of Object.entries(place)) {
    if (!sizes.has(id)) {
      if (["left", "right", "center", "top", "bottom"].includes(id) || /^[+-]\d+$/.test(id))
        errs.push(`place: '${id}' looks like an align edge split off its clause; in a {flow map} a comma ends the entry, so quote the clause ('below A 6, ${id}') or use one 'box: clause' line per box`);
      else errs.push(`place: '${id}' is placed but not defined (defined: ${[...sizes.keys()].join(", ")})`);
      continue;
    }
    clauses.set(id, parse(id, text, errs, defGap));
  }
  for (const id of sizes.keys()) if (!(id in place)) errs.push(`place: '${id}' is defined but not placed; add e.g. '${id}: below <box> 6, left'`);
  for (const [id, cs] of clauses)
    for (const c of cs)
      for (const r of [c.ref, c.ref2])
        if (r !== undefined && !clauses.has(r)) errs.push(`place.${id}: '${r}' is not a placed box`);
  if (errs.length) return { boxes: new Map(), errs };

  const out = new Map<string, Placed>();
  const doing = new Set<string>();
  const sz = (id: string) => ({ w: units(sizes.get(id)!.w), h: units(sizes.get(id)!.h) });
  const get = (id: string, chain: string[]): Placed | undefined => {
    if (out.has(id)) return out.get(id);
    if (doing.has(id)) {
      errs.push(`place: cycle ${[...chain.slice(chain.indexOf(id)), id].join(" -> ")}; anchor one of them with 'at X Y'`);
      return undefined;
    }
    doing.add(id);
    const { w, h } = sz(id);
    let x: number | undefined;
    let y: number | undefined;
    for (const [k, c] of clauses.get(id)!.entries()) {
      if (c.rel === "at") {
        x = c.x;
        y = c.y;
        continue;
      }
      const r = get(c.ref!, [...chain, id]);
      const r2 = c.ref2 ? get(c.ref2, [...chain, id]) : r;
      if (!r || !r2) return undefined;
      const gap = c.gap!;
      if (c.rel === "below" || c.rel === "above") {
        y = c.rel === "below" ? r.y + r.h + gap : r.y - gap - h;
        if (k === 0) {
          const e = c.edge ?? "left";
          x = (e === "left" ? r2.x : e === "right" ? r2.x + r2.w - w : Math.round(r2.x + (r2.w - w) / 2)) + c.off;
        }
      } else {
        x = c.rel === "right-of" ? r.x + r.w + gap : r.x - gap - w;
        if (k === 0) {
          const e = c.edge ?? "top";
          y = (e === "top" ? r2.y : e === "bottom" ? r2.y + r2.h - h : Math.round(r2.y + (r2.h - h) / 2)) + c.off;
        }
      }
    }
    doing.delete(id);
    const p = { x: x!, y: y!, w, h };
    out.set(id, p);
    return p;
  };
  for (const id of clauses.keys()) {
    get(id, []);
    if (errs.length) break;
  }
  if (errs.length) return { boxes: new Map(), errs: [...new Set(errs)] };
  const x0 = Math.min(...[...out.values()].map((b) => b.x));
  const y0 = Math.min(...[...out.values()].map((b) => b.y));
  for (const b of out.values()) {
    b.x -= x0;
    b.y -= y0;
  }
  return { boxes: out, errs };
}

export function withGap(text: string | undefined, side: string, ref: string, gap: number, edge: string): string {
  const [first, ...rest] = (text ?? "").split(";");
  const m = first.trim().match(/^(\S+)\s+(\S+)(?:\s+\d+)?\s*(,.*)?$/);
  if (m && m[1] === side && m[2] === ref) return [`${side} ${ref} ${gap}${m[3] ?? ""}`, ...rest].join(";");
  return `${side} ${ref} ${gap}, ${edge}`;
}

export function lintPlacement(boxes: Map<string, Placed>, minGap: number, order: string[], linked: Set<string> = new Set(), looseGap = 2, place: Record<string, string> = {}): string[] {
  const warns: string[] = [];
  const ids = order.filter((id) => boxes.has(id));
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const a = boxes.get(ids[i])!;
      const b = boxes.get(ids[j])!;
      const need = linked.has(`${ids[i]}|${ids[j]}`) || linked.has(`${ids[j]}|${ids[i]}`) ? minGap : looseGap;
      const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      const fix = () => {
        const right = a.x + a.w + need - b.x;
        const down = a.y + a.h + need - b.y;
        return `'${ids[j]}: ${right <= down ? withGap(place[ids[j]], "right-of", ids[i], need, "top") : withGap(place[ids[j]], "below", ids[i], need, "left")}'`;
      };
      if (gx < 0 && gy < 0) warns.push(`place: '${ids[j]}' overlaps '${ids[i]}' by ${-gx}×${-gy} units; e.g. ${fix()}`);
      else if (gx < 0 && gy < need) warns.push(`place: '${ids[j]}' is ${gy} unit${gy === 1 ? "" : "s"} from '${ids[i]}' (min ${need}${need === minGap ? " between joined boxes: room for both end stubs" : ""}); e.g. ${fix()}`);
      else if (gy < 0 && gx < need) warns.push(`place: '${ids[j]}' is ${gx} unit${gx === 1 ? "" : "s"} from '${ids[i]}' (min ${need}${need === minGap ? " between joined boxes: room for both end stubs" : ""}); e.g. ${fix()}`);
    }
  return warns;
}
