import { autocompletion, completionKeymap, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, bracketMatching, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { setDiagnostics } from "@codemirror/lint";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { vim } from "@replit/codemirror-vim";
import { PALETTE, STATUSES } from "../src/core/theme.ts";
import { FIELDS } from "./fields.ts";
import type { Range } from "./locate.ts";

export interface Diag extends Range {
  severity: "error" | "warning";
  message: string;
}
interface Hooks {
  vim: boolean;
  onChange(text: string): void;
  onCursor(pos: number): void;
}

const theme = EditorView.theme(
  {
    "&": { height: "100%", color: "var(--ink)", backgroundColor: "transparent", fontSize: "13px" },
    ".cm-scroller": { fontFamily: "var(--mono)", lineHeight: "1.55", fontVariantLigatures: "none" },
    ".cm-content": { caretColor: "var(--ink)", padding: "10px 0" },
    ".cm-gutters": { backgroundColor: "var(--panel)", color: "var(--faint)", border: "0" },
    ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "#ffffff0a" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "#5b9cff44 !important" },
    ".cm-cursor": { borderLeftColor: "var(--ink)" },
    ".cm-tooltip": { backgroundColor: "var(--raise)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "6px" },
    ".cm-tooltip-autocomplete ul li[aria-selected]": { backgroundColor: "#5b9cff44", color: "var(--ink)" },
    ".cm-completionDetail": { color: "var(--mute)", fontStyle: "normal" },
    ".cm-completionInfo": { maxWidth: "300px", fontFamily: "var(--sans)", padding: "8px 10px" },
    ".cm-diagnostic": { whiteSpace: "pre-wrap", fontFamily: "var(--mono)", fontSize: "12px" },
    ".cm-panels": { backgroundColor: "var(--raise)", color: "var(--ink)" },
    ".cm-fat-cursor": { background: "#e7eaf0aa !important" },
  },
  { dark: true },
);
const colors = HighlightStyle.define([
  { tag: [t.definition(t.propertyName), t.propertyName], color: "#8fb8ff" },
  { tag: [t.string, t.content], color: "#e7eaf0" },
  { tag: t.comment, color: "#7d8798", fontStyle: "italic" },
  { tag: [t.separator, t.punctuation, t.squareBracket, t.brace], color: "#8b94a5" },
  { tag: [t.number, t.bool, t.null, t.keyword], color: "#3ec7b8" },
]);

function complete(ctx: CompletionContext): CompletionResult | null {
  const text = ctx.state.doc.toString();
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);
  const word = ctx.matchBefore(/[\w-]*/)!;
  if (word.from === word.to && !ctx.explicit) return null;
  const type = text.match(/^type:\s*(\w+)/m)?.[1] ?? "grid";
  const top = [...text.slice(0, line.from).matchAll(/^(\w+):/gm)].at(-1)?.[1];
  const opts = (xs: Iterable<string>, kind = "constant") => ({ from: word.from, options: [...xs].map((label) => ({ label, type: kind })) });
  const keys = (scope: string) => ({
    from: word.from,
    options: FIELDS.filter((f) => f.scope === scope && (f.types as string[]).includes(type)).map((f) => ({ label: f.key, detail: f.value, info: f.doc, apply: f.key + ": ", type: "property" })),
  });
  if (/^type:\s*\w*$/.test(before)) return opts(["grid", "sequence", "er", "class", "schema", "state", "gantt"]);
  if (/^flow:\s*\w*$/.test(before)) return opts(["down", "right"]);
  if (/^fit:\s*\w*$/.test(before)) return opts(["equal", "content"]);
  if (/^\w*$/.test(before)) return top === "body" && type !== "grid" && /^\s/.test(line.text) ? null : keys("spec");
  if (type === "grid") {
    if (/\bstatus:\s*[\w-]*$/.test(before) || (top === "edges" && /\[[\w-]*$/.test(before))) {
      const own = text.match(/^statuses:.*\n((?:[ \t]+.*\n?)*)/m)?.[1] ?? "";
      return opts([...Object.keys(STATUSES), ...[...own.matchAll(/^\s+([\w-]+):/gm)].map((m) => m[1])]);
    }
    if (/\bcolor:\s*\w*$/.test(before)) return opts(Object.keys(PALETTE));
    if (/\bkind:\s*\w*$/.test(before)) return opts(["solid", "dashed", "focus"]);
    const scope = { nodes: "node", edges: "edge", statuses: "status" }[top ?? ""];
    if (scope && /[{,]\s*\w*$/.test(before)) return keys(scope);
    if (/^(rows|cols):\s*\{([^}]*,)?\s*\w*$/.test(before)) return keys("axis");
  }
  if (top === "place" && /^\s+\S+:\s+[\w-]*$/.test(before)) return opts(["at", "below", "above", "right-of", "left-of"], "keyword");
  return null;
}

export function createEditor(parent: HTMLElement, hooks: Hooks) {
  const vimSlot = new Compartment();
  let vimOn = hooks.vim;
  let quiet = false;
  const states = new Map<string, EditorState>();
  let open: string | null = null;

  const make = (doc: string) =>
    EditorState.create({
      doc,
      extensions: [
        vimSlot.of(vimOn ? vim() : []),
        lineNumbers(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        bracketMatching(),
        indentUnit.of("  "),
        yaml(),
        syntaxHighlighting(colors),
        autocompletion({ override: [complete] }),
        keymap.of([...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorView.contentAttributes.of({ "aria-label": "Spec, YAML", spellcheck: "false" }),
        theme,
        EditorView.updateListener.of((u) => {
          if (quiet) return;
          if (u.docChanged) hooks.onChange(u.state.doc.toString());
          if (u.docChanged || u.selectionSet || u.focusChanged) hooks.onCursor(u.state.selection.main.head);
        }),
      ],
    });
  const view = new EditorView({ parent, state: make("") });

  return {
    text: () => view.state.doc.toString(),
    cursor: () => view.state.selection.main.head,
    hasFocus: () => view.hasFocus,
    focus: () => view.focus(),
    open(id: string, text: string) {
      if (open) states.set(open, view.state);
      const kept = states.get(id);
      open = id;
      quiet = true;
      view.setState(kept && kept.doc.toString() === text ? kept : make(text));
      view.dispatch({ effects: vimSlot.reconfigure(vimOn ? vim() : []) });
      quiet = false;
      hooks.onCursor(view.state.selection.main.head);
    },
    forget: (id: string) => void states.delete(id),
    replace(text: string) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    select(r: Range) {
      const to = Math.min(r.to, view.state.doc.lineAt(Math.min(r.from, view.state.doc.length)).to);
      view.dispatch({ selection: { anchor: r.from, head: to }, effects: EditorView.scrollIntoView(r.from, { y: "center", xMargin: 60 }) });
      view.focus();
    },
    setVim(on: boolean) {
      vimOn = on;
      view.dispatch({ effects: vimSlot.reconfigure(on ? vim() : []) });
    },
    diagnostics(ds: Diag[]) {
      const max = view.state.doc.length;
      view.dispatch(setDiagnostics(view.state, ds.map((d) => ({ ...d, from: Math.min(d.from, max), to: Math.min(Math.max(d.to, d.from), max) }))));
    },
  };
}
