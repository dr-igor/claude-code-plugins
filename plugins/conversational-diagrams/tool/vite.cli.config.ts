import { defineConfig } from "vite";

export default defineConfig({
  ssr: { noExternal: true, target: "node" },
  build: {
    ssr: "src/cli/main.ts",
    outDir: "../skills/conversational-diagrams/scripts",
    emptyOutDir: false,
    target: "node20",
    minify: true,
    rollupOptions: { output: { entryFileNames: "conversational-diagrams.mjs", codeSplitting: false } },
  },
});
