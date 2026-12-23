import { measure, render, SpecError } from "../src/core/index.ts";

export interface Job {
  id: number;
  text: string;
}
export type Result = { id: number; svg: string; warnings: string[]; ms: number; type: string; sizes?: string } | { id: number; problems: string[] };

self.onmessage = async (ev: MessageEvent<Job>) => {
  const { id, text } = ev.data;
  let out: Result;
  try {
    const r = await render(text);
    const placed = ["er", "class", "state", "schema"].includes(r.spec.type);
    out = { id, svg: r.svg, warnings: r.warnings, ms: r.ms, type: r.spec.type, sizes: placed ? await measure(text) : undefined };
  } catch (e) {
    out = { id, problems: e instanceof SpecError ? e.problems : [String((e as Error)?.message ?? e)] };
  }
  (self as unknown as Worker).postMessage(out);
};
