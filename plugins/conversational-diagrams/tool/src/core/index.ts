import { parseSpec, SpecError, type Spec } from "./spec.ts";
import { renderGrid } from "./grid/render.ts";
import { renderSequence } from "./sequence.ts";
import { renderGantt } from "./gantt.ts";
import { measureBoxes, renderBoxes } from "./boxes.ts";

export interface Rendered {
  svg: string;
  spec: Spec;
  warnings: string[];
  ms: number;
}

export async function render(text: string): Promise<Rendered> {
  const t0 = performance.now();
  const spec = parseSpec(text);
  const { svg, warnings } =
    spec.type === "grid" ? renderGrid(spec) : spec.type === "sequence" ? renderSequence(spec) : spec.type === "gantt" ? renderGantt(spec) : renderBoxes(spec);
  return { svg, spec, warnings, ms: performance.now() - t0 };
}

export async function measure(text: string): Promise<string> {
  const spec = parseSpec(text);
  if (spec.type === "grid" || spec.type === "sequence" || spec.type === "gantt") throw new SpecError([`measure: '${spec.type}' lays itself out; only er, class, state and schema boxes are placed by hand`]);
  return measureBoxes(spec);
}

export { parseSpec, SpecError };
export type { Spec };
