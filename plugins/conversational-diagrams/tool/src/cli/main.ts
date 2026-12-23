#!/usr/bin/env node
import { readFileSync, writeFileSync, statSync, existsSync, mkdirSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { churn, type Run } from "../core/churn.ts";
import { basename, dirname, extname, join, resolve } from "node:path";
import { measure, render, SpecError } from "../core/index.ts";
import { ensure, find, watch } from "./server.ts";

const USAGE = `conversational-diagrams <command>

  show <spec.yaml>... [--port 4517] [--no-open]        check, and show in the live tab (starts it if needed)
  render <spec.yaml>... [-o out.svg | --out-dir DIR]   render specs to SVG (next to each spec by default)
  watch [file-or-dir] [--port 4517] [--open]           live-reload preview; re-renders on every save
  check <spec.yaml>...                                  validate only; prints problems an agent can act on
  measure <spec.yaml>                                   er/class/state/schema: box sizes in placement units (8 px)
`;

function args(argv: string[]) {
  const pos: string[] = [];
  const opt: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-o") opt.out = argv[++i];
    else if (a.startsWith("--")) {
      const k = a.slice(2);
      const nxt = argv[i + 1];
      if (["port", "out-dir", "idle"].includes(k) && nxt !== undefined) opt[k] = argv[++i];
      else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

export const outPath = (spec: string, outDir?: string) => join(outDir ?? dirname(spec), basename(spec, extname(spec)) + ".svg");

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, opt } = args(rest);
  if (cmd === "render" || cmd === "check" || cmd === "show") {
    if (!pos.length) return console.error(USAGE), 2;
    let bad = 0;
    for (const f of pos) {
      try {
        const text = readFileSync(f, "utf8");
        const r = await render(text);
        const cache = join(tmpdir(), "conversational-diagrams", createHash("sha1").update(resolve(f)).digest("hex").slice(0, 16) + ".json");
        let prev: Run | undefined;
        try {
          prev = JSON.parse(readFileSync(cache, "utf8"));
        } catch {}
        const c = churn(prev, text, r.warnings);
        r.warnings.push(...c.warnings);
        mkdirSync(dirname(cache), { recursive: true });
        writeFileSync(cache, JSON.stringify(c.next));
        if (cmd === "render") {
          const out = typeof opt.out === "string" && pos.length === 1 ? opt.out : outPath(f, opt["out-dir"] as string | undefined);
          mkdirSync(dirname(resolve(out)), { recursive: true });
          writeFileSync(out, r.svg);
          console.log(`${f} -> ${out}  (${r.spec.type}, spec ${r.spec.bytes} B, ${r.ms.toFixed(0)} ms)`);
        } else console.log(`${f}: ok (${r.spec.type})`);
        for (const w of r.warnings) console.warn(`  warning: ${w}`);
      } catch (e) {
        bad++;
        console.error(`${f}:\n${e instanceof SpecError ? e.message : (e as Error).stack}`);
      }
    }
    if (cmd === "show")
      for (const dir of new Set(pos.filter((f) => existsSync(f)).map((f) => dirname(realpathSync(f))))) {
        const { url, started } = await ensure(dir, Number(opt.port ?? 4517), !opt["no-open"]);
        console.log(`live: ${url}${started ? " (started)" : ""}`);
      }
    return bad ? 1 : 0;
  }
  if (cmd === "measure") {
    if (pos.length !== 1) return console.error(USAGE), 2;
    try {
      console.log(await measure(readFileSync(pos[0], "utf8")));
      return 0;
    } catch (e) {
      console.error(e instanceof SpecError ? e.message : (e as Error).stack);
      return 1;
    }
  }
  if (cmd === "watch") {
    const target = resolve(pos[0] ?? "diagrams");
    if (!existsSync(target)) mkdirSync(target, { recursive: true });
    const real = realpathSync(target);
    const isDir = statSync(real).isDirectory();
    const at = await find(real, Number(opt.port ?? 4517));
    if (at.running) return console.log(`already live: http://127.0.0.1:${at.port}/`), 0;
    await watch({ target: real, isDir, port: at.port, open: !!opt.open, idle: Number(opt.idle ?? 0) });
    return new Promise<number>(() => {});
  }
  console.error(USAGE);
  return cmd ? 2 : 0;
}

main().then((code) => process.exit(code ?? 0));
