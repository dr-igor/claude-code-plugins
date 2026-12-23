# conversational-diagrams

Quick diagrams in everyday conversation. Claude writes a short YAML spec that states what the diagram means; the bundled renderer lays it out, routes the connectors, applies one dark visual grammar, lints the result and writes an SVG.

Types: grid (ticket dependencies, deltas, architecture, data flow, swimlanes, flowcharts, kanban, story maps), sequence, state, ER, class, database schema and Gantt.

## In a session

The skill tells Claude to:

1. write `diagrams/<topic>.yaml` in the project
2. run the bundled CLI's `render` command, which writes `diagrams/<topic>.svg` next to the spec
3. fix what the lint reports, in at most two rounds
4. reply with the finding and the SVG's path

`render` works inside the Claude Code sandbox: it writes only next to the spec and to the temp directory. It needs Node 20+ and no install step, because the CLI and its one dependency are committed as a single file.

## Live preview

The preview needs a local port, which the sandbox blocks, so start it yourself in a terminal:

```bash
node <plugin>/skills/conversational-diagrams/scripts/conversational-diagrams.mjs watch diagrams --open
```

It shows every spec in the folder at http://127.0.0.1:4517 and renders again on each save.

## Layout

| Path | What |
|---|---|
| `skills/conversational-diagrams/SKILL.md` | What Claude reads: the workflow and a cheat sheet of the spec |
| `skills/conversational-diagrams/scripts/` | The bundled CLI, built from `tool/`. Don't edit it by hand |
| `tool/src/core/` | Renderer with no Node or DOM APIs: `render(text) -> {svg, spec, warnings, ms}` |
| `tool/src/cli/` | `render`, `check`, `measure`, and the `show` and `watch` preview |
| `tool/playground/` | Interactive reference: examples, a YAML editor with live rendering, field tables |
| `tool/examples/` | Specs for every type; `minimal/` has the smallest valid one of each |
| `tool/docs/spec-v0.md` | The full spec reference |
| `tool/docs/design.md` | Reasons behind the layout, routing and lint |

The source sits in `tool/` because Claude Code installs npm dependencies for a plugin that has a `package.json` and a lockfile at its root.

## Development

Needs Node 22.18+ (which runs the TypeScript source directly) and `just`. Run these in `tool/`:

```bash
just install
just test
just type-check
just bundle       # rebuild the CLI the skill runs, then commit it
just playground   # http://127.0.0.1:4518
just skill-zip    # package the skill for Claude desktop
```

The tests render every example in `SKILL.md` and `examples/`, and fail if the committed bundle doesn't match the source. 

The Claude Code sandbox write-protects the folders of installed marketplace plugins, so `just install` and `just bundle` fail there. Run them in your own terminal, or have Claude work in a copy under `.tmp/`, where installing, testing and bundling all work. The playground and preview need a local port, so they always run in your terminal.

## Licenses

The bundle includes [`yaml`](https://github.com/eemeli/yaml) (ISC, see `LICENSE-yaml.txt`). Text-width tables come from Inter and JetBrains Mono (OFL-1.1) and contain no glyphs.
