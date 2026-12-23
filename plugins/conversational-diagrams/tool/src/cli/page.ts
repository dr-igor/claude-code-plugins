export const PAGE = (dir: string, only: string | null) => `<!doctype html>
<html><head><meta charset="utf-8"><title>Diagrams · ${only ?? dir.split("/").pop()}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #0b0d11; color: #e7eaf0; font: 13px/1.4 Inter, -apple-system, "Helvetica Neue", Arial, sans-serif; }
  header { position: sticky; top: 0; z-index: 2; display: flex; gap: 16px; align-items: baseline; padding: 10px 20px; background: #0b0d11ee; border-bottom: 1px solid #232a36; }
  header b { letter-spacing: 1px; }
  header .dim { color: #5b6474; }
  header label { margin-left: auto; color: #8b94a5; cursor: pointer; user-select: none; }
  #live { width: 8px; height: 8px; border-radius: 50%; background: #5b6474; display: inline-block; }
  #live.on { background: #4cc38a; }
  main { padding: 16px 20px 60px; display: flex; flex-direction: column; gap: 18px; }
  .card { border: 1px solid #232a36; border-radius: 10px; overflow: hidden; background: #0e1116; }
  .card.flash { animation: flash 1.2s ease-out; }
  @keyframes flash { from { border-color: #ff8a3d; } to { border-color: #232a36; } }
  .meta { display: flex; gap: 14px; padding: 7px 12px; color: #8b94a5; border-bottom: 1px solid #1a1f28; font-size: 12px; cursor: pointer; }
  .meta .name { color: #e7eaf0; font-weight: 600; }
  .meta .t { margin-left: auto; color: #5b6474; }
  .body { overflow: auto; }
  .fit .body svg { max-width: 100%; height: auto; display: block; }
  .card.collapsed .body { display: none; }
  pre.err { margin: 0; padding: 14px 16px; color: #ffb3b3; background: #1d1214; white-space: pre-wrap; font: 12px/1.5 "JetBrains Mono", Menlo, monospace; }
  .empty { color: #5b6474; padding: 40px; text-align: center; }
</style></head>
<body class="fit">
<header><span id="live"></span><b>Diagrams</b><span class="dim">${only ? dir + "/" + only : dir}</span>
<label><input type="checkbox" id="fit" checked> fit width</label></header>
<main id="list"><div class="empty">Waiting for a .yaml spec in this folder…</div></main>
<script>
const list = document.getElementById("list");
const cards = new Map();
const kb = (b) => b < 1024 ? b + " B" : (b / 1024).toFixed(1) + " KB";
function card(e, flash) {
  let el = cards.get(e.name);
  if (!el) { el = document.createElement("section"); el.className = "card"; cards.set(e.name, el); }
  el.dataset.mtime = e.mtime;
  const collapsed = el.classList.contains("collapsed");
  el.innerHTML = '<div class="meta"><span class="name"></span><span class="type"></span><span class="size"></span><span class="ms"></span><span class="t"></span></div><div class="body"></div>';
  el.querySelector(".name").textContent = e.name;
  el.querySelector(".type").textContent = e.error ? "error" : e.type;
  el.querySelector(".size").textContent = "spec " + kb(e.bytes) + " (≈" + Math.round(e.bytes / 3.6) + " tokens, est.)";
  el.querySelector(".ms").textContent = e.ms !== undefined ? e.ms + " ms" : "";
  el.querySelector(".t").textContent = new Date(e.mtime).toLocaleTimeString();
  const body = el.querySelector(".body");
  if (e.error) { const pre = document.createElement("pre"); pre.className = "err"; pre.textContent = e.error; body.append(pre); }
  else body.innerHTML = e.svg;
  el.querySelector(".meta").onclick = () => el.classList.toggle("collapsed");
  if (collapsed) el.classList.add("collapsed");
  if (flash) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
  return el;
}
function order() {
  const els = [...cards.values()].sort((a, b) => b.dataset.mtime - a.dataset.mtime);
  list.replaceChildren(...els);
  if (!els.length) list.innerHTML = '<div class="empty">Waiting for a .yaml spec in this folder…</div>';
}
fetch("/state").then(r => r.json()).then(all => { all.forEach(e => card(e, false)); order(); });
document.getElementById("fit").onchange = (ev) => document.body.classList.toggle("fit", ev.target.checked);
function connect() {
  const es = new EventSource("/events");
  const live = document.getElementById("live");
  es.onopen = () => live.classList.add("on");
  es.onerror = () => live.classList.remove("on");
  es.addEventListener("update", (m) => { card(JSON.parse(m.data), true); order(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  es.addEventListener("remove", (m) => { const n = JSON.parse(m.data).name; cards.get(n)?.remove(); cards.delete(n); order(); });
}
connect();
</script></body></html>`;
