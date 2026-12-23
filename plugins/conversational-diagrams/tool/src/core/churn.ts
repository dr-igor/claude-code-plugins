import { parse as parseYaml } from "yaml";

export interface Run {
  text: string;
  warnings: string[];
  streak: number;
}

const STRUCT = "[restructure]";
const num = (s: string) => s.replace(/[+-]?\d+(\.\d+)?/g, "#");

function shape(text: string): string | undefined {
  try {
    const doc = parseYaml(text) as Record<string, unknown>;
    const place = doc?.place && typeof doc.place === "object" ? Object.fromEntries(Object.entries(doc.place as Record<string, unknown>).map(([k, v]) => [k, num(String(v))])) : doc?.place;
    return JSON.stringify({ ...doc, place });
  } catch {
    return undefined;
  }
}

export function churn(prev: Run | undefined, text: string, warnings: string[]): { warnings: string[]; next: Run } {
  const structural = warnings.filter((w) => w.startsWith(STRUCT));
  const next: Run = { text, warnings, streak: structural.length ? (prev?.streak ?? 0) + 1 : 0 };
  const out: string[] = [];
  if (prev && prev.text !== text && structural.length) {
    const a = shape(prev.text);
    const spacingOnly = a !== undefined && a === shape(text);
    const kept = structural.filter((w) => prev.warnings.some((p) => num(p) === num(w)));
    if (spacingOnly && kept.length)
      out.push(`${STRUCT} churn: ${kept.length} structural warning${kept.length > 1 ? "s" : ""} survived a spacing-only change; gaps won't fix ${kept.length > 1 ? "them" : "it"}. Change the arrangement (swap boxes, move a box to another side of its partner, split the diagram) instead`);
  }
  if (next.streak >= 3) out.push(`${STRUCT} ${next.streak} runs in a row with structural warnings; stop after two fixes and report what remains`);
  return { warnings: out, next };
}
