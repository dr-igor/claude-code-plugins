import "./style.css";
import { CATALOG, EXAMPLES, slug, type Example, type TypeDoc } from "./catalog.ts";
import { createEditor } from "./editor.ts";
import { BODY_LINES, FIELDS, SCOPES, fieldAt, type Field, type Scope } from "./fields.ts";
import { SpecMap, refOf, type Range } from "./locate.ts";
import { SOURCES } from "./sources.ts";
import { Renderer } from "./renderer.ts";
import type { Result } from "./worker.ts";

type Entry = Example & { type: TypeDoc };
const byId = new Map<string, Entry>(EXAMPLES.map((e) => [e.id, e]));
const bySlug = new Map<string, Entry>(EXAMPLES.map((e) => [slug(e.id), e]));

type Kid = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  el.append(...(kids.filter(Boolean) as (Node | string)[]));
  return el;
}

const KEY = "conversational-diagrams-playground:v1";
const saved: { edits: Record<string, string>; vim: boolean; stacked: boolean } = { edits: {}, vim: false, stacked: false };
try {
  const s = JSON.parse(localStorage.getItem(KEY) ?? "{}");
  Object.assign(saved.edits, s.edits);
  for (const id of ["er", "class"])
    if (saved.edits[id + "-native"] !== undefined) {
      saved.edits[id] = saved.edits[id + "-native"];
      delete saved.edits[id + "-native"];
    }
  saved.vim = !!s.vim;
  saved.stacked = !!s.stacked;
} catch {}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {}
};

let sources = SOURCES;
const renderer = new Renderer();
let current: Entry | null = null;
let last: { text: string; map: SpecMap } | null = null;
let zoom: number | "fit" = "fit";

const nav = h("nav", { "aria-label": "Diagram types" });
const jump = h("select", { id: "jump", "aria-label": "Example", onchange: () => (location.hash = jump.value) });
const main = h("main");
document.getElementById("app")!.replaceChildren(nav, main);

function drawNav() {
  const link = (href: string, text: string, on: boolean, edited = false) =>
    h("a", { href: "#" + href, "aria-current": on ? "page" : undefined }, text, edited && h("span", { class: "edited", title: "You changed this spec" }, "edited"));
  nav.replaceChildren(
    link("overview", "All diagrams", !current),
    ...CATALOG.map((t) =>
      h("section", {}, h("h2", {}, t.name), ...t.examples.map((e) => link(slug(e.id), e.name, current?.id === e.id, saved.edits[e.id] !== undefined))),
    ),
  );
  jump.replaceChildren(
    h("option", { value: "overview" }, "All diagrams"),
    ...CATALOG.map((t) => h("optgroup", { label: t.name }, ...t.examples.map((e) => h("option", { value: slug(e.id) }, e.name)))),
  );
  jump.value = current ? slug(current.id) : "overview";
}

let overviewRun = 0;
async function drawOverview() {
  const run = ++overviewRun;
  const frames = new Map<string, HTMLElement>();
  const count = EXAMPLES.length;
  main.replaceChildren(
    h("div", { class: "narrow-jump" }, jump),
    h("header", { class: "intro" }, h("h1", {}, "Diagram specs"), h("p", {}, `${CATALOG.length} spec types, ${count} examples. Open one to edit its YAML; the diagram redraws as you type.`)),
    ...CATALOG.map((t) =>
      h(
        "section",
        { class: "shelf" },
        h("div", { class: "shelf-head" }, h("h2", {}, t.name), h("p", {}, t.use)),
        h(
          "div",
          { class: "thumbs" },
          ...t.examples.map((e) => {
            const frame = h("div", { class: "thumb" });
            frames.set(e.id, frame);
            return h("a", { href: "#" + slug(e.id) }, frame, h("span", {}, e.name));
          }),
        ),
      ),
    ),
    h("p", { class: "foot" }, "Planned but not built: ring, stack, nested, spine and tree layouts."),
  );
  for (const e of EXAMPLES) {
    const r = await renderer.run(textOf(e.id));
    if (run !== overviewRun) return;
    const f = frames.get(e.id)!;
    if (r && "svg" in r) f.innerHTML = r.svg;
    else f.append(h("p", { class: "thumb-err" }, "This spec has an error"));
  }
}

const textOf = (id: string) => saved.edits[id] ?? sources[id];

const editorHost = h("div", { class: "editor" });
const helpBox = h("div", { class: "help", "aria-live": "off" });
const problems = h("div", { class: "problems", role: "status" });
const stage = h("div", { class: "stage", tabindex: "0", "aria-label": "Rendered diagram" });
const stat = h("span", { class: "stat" });
const sizes = h("details", { class: "sizes" });
const vimBox = h("input", { type: "checkbox", id: "vim", onchange: () => setVim(vimBox.checked) });
vimBox.checked = saved.vim;
const resetBtn = h("button", { type: "button", onclick: () => current && editor.replace(sources[current.id]) }, "Reset");
const fitBtn = h("button", { type: "button", onclick: () => setZoom("fit") }, "Fit");
const zoomOut = h("button", { type: "button", "aria-label": "Zoom out", onclick: () => setZoom(scaleNow() / 1.25) }, "−");
const zoomIn = h("button", { type: "button", "aria-label": "Zoom in", onclick: () => setZoom(scaleNow() * 1.25) }, "+");
const pct = h("button", { type: "button", title: "Actual size", onclick: () => setZoom(1) }, "100%");

const stackBtn = h("button", { type: "button", class: "stack-toggle", title: "Put the diagram above the spec, at full width", onclick: () => setStacked(!saved.stacked) }, "Wide");

const copyBtn = (label: string, get: () => string | undefined) => {
  const b = h("button", { type: "button" }, label);
  b.addEventListener("click", async () => {
    const t = get();
    if (!t) return;
    try {
      await navigator.clipboard.writeText(t);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Copy was blocked";
    }
    setTimeout(() => (b.textContent = label), 1400);
  });
  return b;
};
let lastSvg = "";

const editor = createEditor(editorHost, {
  vim: saved.vim,
  onChange(text) {
    if (!current) return;
    const was = saved.edits[current.id] !== undefined;
    if (text === sources[current.id]) delete saved.edits[current.id];
    else saved.edits[current.id] = text;
    if (was !== (saved.edits[current.id] !== undefined)) drawNav();
    resetBtn.disabled = saved.edits[current.id] === undefined;
    save();
    schedule();
  },
  onCursor(pos) {
    showHelp(pos);
    linkFromCursor(pos);
  },
});

function setVim(on: boolean) {
  saved.vim = on;
  save();
  editor.setVim(on);
  editor.focus();
}

const splitter = h("div", { class: "splitter", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize the editor", tabindex: "0" });
const bench = h(
  "div",
  { class: "bench" },
  h(
    "section",
    { class: "pane spec", "aria-label": "Spec" },
    h("div", { class: "bar" }, h("strong", {}, "Spec"), h("span", { class: "gap" }), h("label", { for: "vim" }, vimBox, "Vim keys"), resetBtn, copyBtn("Copy spec", () => editor.text())),
    editorHost,
    helpBox,
    problems,
  ),
  splitter,
  h(
    "section",
    { class: "pane out", "aria-label": "Diagram" },
    h("div", { class: "bar" }, stat, h("span", { class: "gap" }), zoomOut, pct, zoomIn, fitBtn, stackBtn, copyBtn("Copy SVG", () => lastSvg)),
    stage,
    sizes,
  ),
);
function setStacked(on: boolean) {
  saved.stacked = on;
  save();
  bench.classList.toggle("stacked", on);
  stackBtn.setAttribute("aria-pressed", String(on));
}
setStacked(saved.stacked);
{
  const setW = (px: number) => {
    const w = bench.clientWidth;
    bench.style.setProperty("--split", Math.min(75, Math.max(22, (px / w) * 100)).toFixed(1) + "%");
    applyZoom();
  };
  splitter.addEventListener("pointerdown", (e) => {
    splitter.setPointerCapture(e.pointerId);
    const x0 = bench.getBoundingClientRect().left;
    const move = (m: PointerEvent) => setW(m.clientX - x0);
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("lostpointercapture", () => splitter.removeEventListener("pointermove", move), { once: true });
  });
  splitter.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowLeft" ? -24 : e.key === "ArrowRight" ? 24 : 0;
    if (d) setW(editorHost.clientWidth + d);
  });
}

const fieldRef = h("div", { class: "fields" });
const heading = h("header", { class: "intro" });

function drawExample(e: Entry) {
  overviewRun++;
  const typeChanged = current?.type.id !== e.type.id || !fieldRef.childElementCount;
  current = e;
  heading.replaceChildren(
    h("h1", {}, e.type.name),
    h("p", {}, e.type.use + " " + e.type.layout),
    h("p", { class: "blurb" }, h("strong", {}, e.name + ". "), e.blurb),
  );
  if (!bench.isConnected) main.replaceChildren(h("div", { class: "narrow-jump" }, jump), heading, bench, fieldRef);
  if (typeChanged) drawFields(e.type);
  zoom = "fit";
  stage.replaceChildren();
  lastSvg = "";
  problems.replaceChildren();
  stat.textContent = "";
  resetBtn.disabled = saved.edits[e.id] === undefined;
  editor.open(e.id, textOf(e.id));
  drawNav();
  render();
}

let timer = 0;
function schedule() {
  clearTimeout(timer);
  timer = window.setTimeout(render, 90);
}
async function render() {
  clearTimeout(timer);
  const text = editor.text();
  const forId = current?.id;
  const slow = setTimeout(() => (stat.textContent = "Rendering…"), 400);
  const r = await renderer.run(text);
  clearTimeout(slow);
  if (!r || current?.id !== forId) return;
  show(text, r);
}

function show(text: string, r: Result) {
  const map = new SpecMap(text);
  last = { text, map };
  const bytes = new TextEncoder().encode(text).length;
  const items: { msg: string; level: "error" | "warning"; at: Range | null }[] = [];
  if ("svg" in r) {
    lastSvg = r.svg;
    const keep = { x: stage.scrollLeft, y: stage.scrollTop };
    stage.innerHTML = r.svg;
    stage.classList.remove("stale");
    applyZoom();
    stage.scrollTo(keep.x, keep.y);
    linkElements(map);
    for (const w of r.warnings) items.push({ msg: w, level: "warning", at: map.problem(w) });
    stat.replaceChildren(h("b", { class: "ok" }, "Rendered"), ` in ${Math.max(1, Math.round(r.ms))} ms · ${bytes.toLocaleString()} B spec, about ${Math.round(bytes / 3.6).toLocaleString()} tokens`);
    sizes.hidden = !r.sizes;
    if (r.sizes) sizes.replaceChildren(h("summary", {}, "Box sizes for placing (units of 8 px)"), h("pre", {}, r.sizes));
  } else {
    stage.classList.add("stale");
    stat.replaceChildren(h("b", { class: "bad" }, "Not rendered"), lastSvg ? " · showing the last good version" : "");
    for (const p of r.problems) items.push({ msg: p, level: "error", at: map.problem(p) });
  }
  problems.replaceChildren(
    ...items.map((i) => {
      const line = i.at && map.lineOf(i.at.from);
      return h("button", { type: "button", class: i.level, disabled: !i.at, onclick: () => i.at && editor.select(i.at) }, h("span", {}, line ? `Line ${line}` : i.level === "error" ? "Error" : "Lint"), h("span", {}, i.msg));
    }),
  );
  editor.diagnostics(items.filter((i) => i.at).map((i) => ({ ...i.at!, severity: i.level, message: i.msg })));
  if (editor.hasFocus()) linkFromCursor(editor.cursor());
}

let linked: { el: Element; line: number }[] = [];
const refFrom = (el: Element) => refOf({ node: el.getAttribute("data-node"), edge: el.getAttribute("data-edge"), line: el.getAttribute("data-line") });
function linkElements(map: SpecMap) {
  linked = [];
  for (const el of stage.querySelectorAll("[data-node],[data-edge],[data-line]")) {
    const ref = refFrom(el);
    const at = ref && map.element(ref);
    if (at) {
      linked.push({ el, line: map.lineOf(at.from) });
      el.classList.add("pick");
    }
  }
}
function linkFromCursor(pos: number) {
  if (!last || last.text !== editor.text()) return;
  const line = last.map.lineOf(pos);
  for (const l of linked) l.el.classList.toggle("lit", l.line === line);
}
let drag: { x: number; y: number; l: number; t: number; moved: boolean } | null = null;
stage.addEventListener("pointerdown", (e) => {
  if (e.button === 0 && e.pointerType === "mouse") drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop, moved: false };
});
window.addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
  drag.moved = true;
  stage.classList.add("dragging");
  stage.scrollTo(drag.l - (e.clientX - drag.x), drag.t - (e.clientY - drag.y));
});
let dragged = false;
window.addEventListener("pointerup", () => {
  dragged = !!drag?.moved;
  drag = null;
  stage.classList.remove("dragging");
});
stage.addEventListener("click", (e) => {
  if (dragged || !last || last.text !== editor.text()) return;
  for (let el = e.target as Element | null; el && el !== stage; el = el.parentElement) {
    const ref = refFrom(el);
    const at = ref && last.map.element(ref);
    if (at) return editor.select(at);
  }
});

const natural = () => {
  const s = stage.querySelector("svg");
  return s ? { s, w: s.viewBox.baseVal.width, h: s.viewBox.baseVal.height } : null;
};
function scaleNow(): number {
  const n = natural();
  return n ? n.s.getBoundingClientRect().width / n.w : 1;
}
function setZoom(z: number | "fit") {
  zoom = z === "fit" ? z : Math.min(4, Math.max(0.15, z));
  applyZoom();
}
function applyZoom() {
  const n = natural();
  if (!n) return;
  const fit = Math.min(stage.clientWidth / n.w, stage.clientHeight / n.h, 1.25);
  const k = zoom === "fit" ? fit : zoom;
  n.s.setAttribute("width", String(n.w * k));
  n.s.setAttribute("height", String(n.h * k));
  pct.textContent = Math.round(k * 100) + "%";
  fitBtn.setAttribute("aria-pressed", String(zoom === "fit"));
}
stage.addEventListener(
  "wheel",
  (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const box = stage.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    const k0 = scaleNow();
    const [ux, uy] = [(stage.scrollLeft + px) / k0, (stage.scrollTop + py) / k0];
    setZoom(k0 * Math.exp(-e.deltaY * 0.01));
    const k1 = scaleNow();
    stage.scrollTo(ux * k1 - px, uy * k1 - py);
  },
  { passive: false },
);
const stageSize = new ResizeObserver(() => applyZoom());
stageSize.observe(stage);

const seeOf = (f: Field, t: TypeDoc) => f.see[t.id] ?? f.see["*"];
const rowId = (f: Field) => `field-${f.scope}-${f.key}`;

function drawFields(t: TypeDoc) {
  const mine = FIELDS.filter((f) => f.types.includes(t.id));
  const groups = (Object.keys(SCOPES) as Scope[]).map((s) => [s, mine.filter((f) => f.scope === s)] as const).filter(([, fs]) => fs.length);
  const lines = BODY_LINES[t.id];
  const sections: Kid[] = [
    ...groups.map(([s, fs]) =>
      h(
        "section",
        {},
        h("h2", {}, SCOPES[s].heading),
        h("p", {}, SCOPES[s].intro),
        h(
          "table",
          {},
          h("thead", {}, h("tr", {}, h("th", {}, "Field"), h("th", {}, "Write"), h("th", {}, "What it does"), h("th", {}, "See it"))),
          h(
            "tbody",
            {},
            ...fs.map((f) => {
              const see = seeOf(f, t);
              return h(
                "tr",
                { id: rowId(f) },
                h("td", {}, h("code", {}, f.key), f.required ? h("span", { class: "req" }, "required") : null),
                h("td", {}, h("span", { class: "val" }, f.value)),
                h("td", {}, f.doc),
                h("td", {}, see ? h("button", { type: "button", onclick: () => showField(f, t) }, byId.get(see)!.name) : ""),
              );
            }),
          ),
        ),
      ),
    ),
    lines &&
      h(
        "section",
        {},
        h("h2", {}, "Body lines"),
        h("p", {}, "What body reads for this type, one statement per line. %% starts a comment."),
        h(
          "table",
          { class: "lines" },
          h("thead", {}, h("tr", {}, h("th", {}, "Write"), h("th", {}, "What it draws"))),
          h("tbody", {}, ...lines.map((l) => h("tr", {}, h("td", {}, h("pre", {}, l.write)), h("td", {}, l.doc)))),
        ),
      ),
  ];
  fieldRef.replaceChildren(...(sections.filter(Boolean) as Node[]));
}

function findField(map: SpecMap, f: Field): Range | null {
  const js = map.doc.toJS() as Record<string, any>;
  if (f.scope === "spec") return js?.[f.key] === undefined ? null : map.range([f.key]);
  const roots = { axis: ["rows", "cols"], node: ["nodes"], edge: ["edges"], status: ["statuses"] }[f.scope];
  for (const root of roots) {
    if (f.scope === "axis") {
      if (js?.[root]?.[f.key] !== undefined && !Array.isArray(js[root])) return map.range([root, f.key]);
      continue;
    }
    for (const [k, v] of Object.entries(js?.[root] ?? {}))
      if (v && typeof v === "object" && f.key in v) return map.range([root, f.scope === "edge" ? Number(k) : k, f.key]);
  }
  return null;
}

function showField(f: Field, t: TypeDoc) {
  let at = current?.type.id === t.id ? findField(new SpecMap(editor.text()), f) : null;
  if (!at) {
    const see = byId.get(seeOf(f, t)!)!;
    history.pushState(null, "", "#" + slug(see.id));
    drawExample(see);
    at = findField(new SpecMap(editor.text()), f);
  }
  bench.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  if (at) editor.select(at);
}

function showHelp(pos: number) {
  const map = last?.text === editor.text() ? last.map : new SpecMap(editor.text());
  const f = fieldAt(map.pathAt(pos), map.type);
  document.querySelector(".fields tr.now")?.classList.remove("now");
  if (!f) return helpBox.replaceChildren(h("span", { class: "hint" }, "Put the cursor on a field to see what it does. Click a box or line in the diagram to find it here."));
  document.getElementById(rowId(f))?.classList.add("now");
  helpBox.replaceChildren(h("code", {}, f.key), h("span", { class: "val" }, f.value), h("p", {}, f.doc));
}

function route() {
  const e = bySlug.get(location.hash.slice(1));
  if (e) {
    if (e.id !== current?.id || !bench.isConnected) {
      drawExample(e);
      scrollTo(0, 0);
    }
    return;
  }
  current = null;
  drawNav();
  drawOverview();
  scrollTo(0, 0);
}
addEventListener("hashchange", route);
addEventListener("popstate", route);
route();

if (import.meta.hot)
  import.meta.hot.accept("./sources.ts", (m) => {
    const next = (m as unknown as { SOURCES: Record<string, string> } | undefined)?.SOURCES;
    if (!next) return;
    const changed = Object.keys(next).filter((id) => next[id] !== sources[id]);
    sources = next;
    for (const id of changed) delete saved.edits[id];
    save();
    const id = changed.find((c) => byId.has(c));
    if (!id) return;
    if (current?.id === id) editor.replace(next[id]);
    else {
      editor.forget(id);
      location.hash = slug(id);
    }
  });
