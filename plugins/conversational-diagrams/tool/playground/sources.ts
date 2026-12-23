const files = import.meta.glob("../examples/**/*.yaml", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
export const SOURCES: Record<string, string> = Object.fromEntries(Object.entries(files).map(([p, text]) => [p.replace("../examples/", "").replace(/\.yaml$/, ""), text]));
