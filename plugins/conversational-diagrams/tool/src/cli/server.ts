import { createServer, type ServerResponse } from "node:http";
import { readFileSync, readdirSync, statSync, watch as fsWatch, writeFileSync, existsSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { spawn } from "node:child_process";
import { render, SpecError } from "../core/index.ts";
import { PAGE } from "./page.ts";

export interface Entry {
  name: string;
  mtime: number;
  bytes: number;
  type?: string;
  ms?: number;
  svg?: string;
  error?: string;
}

const isSpec = (f: string) => /\.(ya?ml)$/i.test(f);

const PORTS = 20;

async function probe(port: number): Promise<{ target: string } | "other" | "free"> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/about`, { signal: AbortSignal.timeout(500) });
    const a = (await r.json()) as { previewTarget?: string };
    return a.previewTarget ? { target: a.previewTarget } : "other";
  } catch (e) {
    return (e as { cause?: { code?: string } }).cause?.code === "ECONNREFUSED" ? "free" : "other";
  }
}

export async function find(target: string, port: number): Promise<{ port: number; running: boolean }> {
  let free: number | undefined;
  for (let p = port; p < port + PORTS; p++) {
    const a = await probe(p);
    if (typeof a === "object" && a.target === target) return { port: p, running: true };
    if (a === "free") free ??= p;
  }
  if (free === undefined) throw new Error(`no free port in ${port}–${port + PORTS - 1}; pass --port`);
  return { port: free, running: false };
}

export async function ensure(dir: string, port: number, open: boolean): Promise<{ url: string; started: boolean }> {
  const at = await find(dir, port);
  const url = `http://127.0.0.1:${at.port}/`;
  if (at.running) return { url, started: false };
  spawn(process.execPath, [process.argv[1], "watch", dir, "--port", String(at.port), "--idle", "60", ...(open ? ["--open"] : [])], { stdio: "ignore", detached: true }).unref();
  for (let i = 0; i < 50; i++) {
    const a = await probe(at.port);
    if (typeof a === "object") return { url, started: true };
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error(`the preview did not start on ${url}`);
}

export async function watch(o: { target: string; isDir: boolean; port: number; open: boolean; idle?: number }) {
  const dir = o.isDir ? o.target : dirname(o.target);
  const only = o.isDir ? null : basename(o.target);
  const entries = new Map<string, Entry>();
  const clients = new Set<ServerResponse>();

  const send = (event: string, data: unknown) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(msg);
  };

  const build = async (name: string): Promise<Entry | null> => {
    const path = join(dir, name);
    if (!existsSync(path)) return null;
    const text = readFileSync(path, "utf8");
    const e: Entry = { name, mtime: statSync(path).mtimeMs, bytes: Buffer.byteLength(text) };
    try {
      const r = await render(text);
      Object.assign(e, { svg: r.svg, ms: Math.round(r.ms), type: r.spec.type });
      writeFileSync(join(dir, basename(name, extname(name)) + ".svg"), r.svg);
    } catch (err) {
      e.error = err instanceof SpecError ? err.message : String((err as Error).stack ?? err);
    }
    return e;
  };

  const names = () => readdirSync(dir).filter((f) => isSpec(f) && (!only || f === only));
  for (const n of names()) {
    const e = await build(n);
    if (e) entries.set(n, e);
  }

  const timers = new Map<string, NodeJS.Timeout>();
  fsWatch(dir, (_ev, file) => {
    if (!file || !isSpec(file) || (only && file !== only)) return;
    clearTimeout(timers.get(file));
    timers.set(
      file,
      setTimeout(async () => {
        const e = await build(file);
        if (!e) {
          entries.delete(file);
          send("remove", { name: file });
          return;
        }
        entries.set(file, e);
        send("update", e);
        console.log(`${new Date().toLocaleTimeString()}  ${file}  ${e.error ? "ERROR\n" + e.error : `${e.type}, ${e.ms} ms`}`);
      }, 60),
    );
  });

  const server = createServer((req, res) => {
    if (req.url === "/" || req.url?.startsWith("/?")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(PAGE(dir, only));
    } else if (req.url === "/about") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ previewTarget: o.target }));
    } else if (req.url === "/state") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify([...entries.values()]));
    } else if (req.url === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      res.write(": hello\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((ok, fail) => server.once("error", fail).listen(o.port, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${o.port}/`;
  console.log(`watching ${only ? join(dir, only) : dir}  ->  ${url}`);
  if (o.open) spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  if (o.idle) {
    let quiet = 0;
    setInterval(() => {
      quiet = clients.size ? 0 : quiet + 1;
      if (quiet >= o.idle!) process.exit(0);
    }, 60_000);
  }
}
