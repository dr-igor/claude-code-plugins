import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  root: "playground",
  plugins: [viteSingleFile()],
  build: { outDir: "../out/playground", emptyOutDir: true, assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 10_000 },
  worker: { format: "iife" },
  server: { host: "127.0.0.1", port: 4518 },
});
