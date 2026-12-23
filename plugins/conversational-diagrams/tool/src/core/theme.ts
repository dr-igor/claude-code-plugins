export const C = {
  bg: "#0e1116",
  lane: "#151a22",
  grid: "#232a36",
  node: "#1b2029",
  nodeDim: "#151920",
  badge: "#2a3140",
  ink: "#e7eaf0",
  mute: "#8b94a5",
  faint: "#5b6474",
  accent: "#ff8a3d",
} as const;

export const PALETTE: Record<string, string> = {
  gray: "#6b7280",
  light: "#c3c9d4",
  blue: "#5b9cff",
  purple: "#b48cff",
  red: "#ff6b6b",
  green: "#4cc38a",
  amber: "#f2b84b",
  teal: "#3ec7b8",
};

export const FONT = "Inter, -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif";
export const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace";

export interface StatusStyle {
  color: string;
  label: string;
  dash?: string;
  dim?: boolean;
  strike?: boolean;
  glyph?: string;
  strong?: boolean;
  hollow?: boolean;
}

export const STATUSES: Record<string, StatusStyle> = {
  todo: { color: PALETTE.light, label: "to do" },
  progress: { color: PALETTE.blue, label: "in progress", strong: true },
  review: { color: PALETTE.purple, label: "in review", strong: true },
  blocked: { color: PALETTE.red, label: "blocked", strong: true },
  done: { color: PALETTE.gray, label: "done", dim: true, glyph: "✓" },
  discovered: { color: PALETTE.teal, label: "discovered", dash: "5 3" },
  same: { color: PALETTE.gray, label: "unchanged", dim: true },
  added: { color: PALETTE.green, label: "added", glyph: "+", strong: true },
  modified: { color: PALETTE.amber, label: "changed", glyph: "Δ", strong: true },
  removed: { color: PALETTE.red, label: "removed", glyph: "−", dash: "5 4", strike: true, dim: true },
  moved: { color: PALETTE.purple, label: "moved", glyph: "→", strong: true },
  ghost: { color: PALETTE.purple, label: "old location", dash: "2 3", hollow: true, dim: true },
};

export function edgeStyle(status: string | undefined, statuses: Record<string, StatusStyle>) {
  if (!status) return { color: C.mute, width: 1.2, dash: undefined as string | undefined, opacity: 0.85 };
  const s = statuses[status];
  return {
    color: s.color,
    width: s.strong ? 1.8 : 1.2,
    dash: s.dash,
    opacity: s.dim ? 0.7 : 0.95,
  };
}
