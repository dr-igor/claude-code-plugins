# Claude Code Plugin Marketplace

Personal marketplace for Claude Code plugins that inject language-specific coding guidelines into your development sessions.

> DISCLAIMER: This is all maintained for my own personal benefit. I am sharing it in case others find some aspect of it useful, but it is not intended to be directly consumable by anyone else.
>
> The project does not accept contributions; if you want something changed for personal use, you are more than welcome to fork it and modify to your own needs.

## Overview

This marketplace provides plugins that automatically inject best practices and coding guidelines whenever you work on projects in specific languages. Each plugin uses two complementary hooks:

- A `SessionStart` hook that adds a lightweight pointer (`CLAUDE_.md`) listing the available context files.
- A `PreToolUse` hook that **deterministically** injects the full guideline files the moment you edit a matching file (e.g. a `.py` edit pulls in the Python conventions). This is pure rule evaluation — no LLM decides relevance — and each context is injected at most once per compaction window, verified by scanning the conversation transcript. This ensures less sophisticated models still receive the right context without bloating it with rules they don't need.

## Prerequisites

- **Python 3**: All plugins require Python 3 to be installed and available in your PATH.
- **Claude Code**: These plugins are designed for use with Claude Code.

## Available Plugins

### Core Context (`core-context`)

Injects global, language-agnostic coding-rule files from `~/.claude/additional-context/` based on what you are doing:

- **On editing any recognized code file**: `code-fundamentals.md` and `narrative-code-flow.md`; plus `software-engineering.md` when a project marker (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Makefile`, …) is found in the file's ancestor directories.
- **On running a shell command**: `terminal-tool-usage.md`; plus `linting.md` when the command invokes a known linter/formatter (`ruff`, `eslint`, `prettier`, `mypy`, `cargo clippy`, `shellcheck`, `terraform fmt`, …).

**Best for**: applying your personal global coding rules across every language. Requires the corresponding files to exist under `~/.claude/additional-context/`.

### Python (`python`)

Injects Python coding conventions and advanced software engineering patterns:

**Conventions:**

- Strict typing with type hints and generic types
- Modern Python idioms (`pathlib`, f-strings, dataclasses, `Protocol`s)
- Dependency management with `uv` and `pyproject.toml`
- Pythonic error handling ("ask forgiveness, not permission")
- Declarative vs imperative code patterns
- Full-object assertions in pytest

**Engineering:**

- Behavioral testing over structural testing
- Type discrimination at ingestion with error wrapping
- Encapsulating external resources in client protocols

**Best for**: Python 3.10+ projects

### TypeScript (`typescript`)

Injects TypeScript coding conventions and advanced software engineering patterns:

**Conventions:**

- Required use of TypeScript (no untyped JavaScript)
- Strict typing (no `any`, use `unknown` when necessary)
- Declarative vs imperative code patterns
- Proper resource cleanup with try/finally

**Engineering:**

- Behavioral testing over structural testing
- Type discrimination at ingestion with error wrapping
- Type guards and discriminated unions

**Best for**: TypeScript/JavaScript projects

### Rust (`rust`)

Injects Rust coding conventions and advanced software engineering patterns:

**Conventions:**

- Declarative vs imperative code patterns (iterator chains)
- RAII patterns with Drop trait for resource cleanup
- Custom RAII guards for transactions and resources

**Engineering:**

- Type discrimination at ingestion using `serde` tagged enums
- Pattern matching for type-specific logic

**Best for**: Rust projects and CLI tools

### Go (`golang`)

Injects Go conventions following Effective Go principles:

- Code style and formatting (`gofmt`, naming conventions, acronym consistency)
- Package organization (single responsibility, avoiding util packages)
- Error handling (wrapping with context, error chains, sentinel errors)
- Interfaces and types (define where consumed, accept interfaces/return structs)
- Concurrency patterns (goroutines, channels, context propagation)
- Context best practices (first parameter, never store in structs)

**Best for**: Go projects and services

### GitHub Actions (`gha`)

Injects GitHub Actions workflow conventions:

- Security: avoid direct context variable substitution in scripts (use environment variables)
- Reusability: search for existing reputable actions before reimplementing common functionality

**Best for**: Repositories with `.github/workflows/` CI/CD pipelines

### Fish (`fish`)

Injects Fish shell scripting conventions focused on bash/zsh compatibility issues:

- **Critical:** No heredoc support (`<< EOF ... EOF`) - use multi-line strings with pipes instead
- Variable assignment and usage (`set`, `set -l`, `set -x`, `set -Ux`)
- Fish paths as lists (not colon-separated strings)
- Command substitution syntax (`set value (command)`)
- Redirection patterns (`&>` for stdout and stderr)
- Conditional expressions (`test`/`[`, no `[[`, close with `end` not `fi`)

**Best for**: Fish shell script development and configuration

### Terraform/OpenTofu (`tf`)

Injects Terraform/OpenTofu infrastructure-as-code conventions:

- Tool preference: prefer OpenTofu for new projects, use existing tool for existing projects
- Version management: bounded version constraints (`>= 1.10, < 1.16`)
- Provider configuration: pessimistic version pinning (`~>`), no hardcoded credentials
- Module structure: standard file layout (`main.tf`, `variables.tf`, `outputs.tf`, etc.)
- Naming conventions: `snake_case`, descriptive names, `enable_`/`is_` boolean prefixes
- Variables and outputs: always include `type` and `description`, use validation blocks
- Data sources over hardcoding: look up existing infrastructure
- State management: remote backends with locking, separate state per environment
- Security: no secrets in code/state, `sensitive = true` for sensitive values
- Testing: built-in `terraform test`/`tofu test` framework with behavioral assertions
- Expressions: `for_each` over `count`, use `locals` for repeated expressions

**Best for**: Terraform/OpenTofu infrastructure-as-code projects (versions 1.10+)

### Browser (`browser`)

Injects `sandbox-interop.md`, guidance for running Chromium-based tools (Playwright, Vitest browser mode, Puppeteer, `playwright-cli`) under the Claude Code sandbox on macOS:

- Why multi-process Chromium dies in the sandbox, and which settings don't help
- Option A: single-process Chromium with everything sandboxed
- Option B: a browser server outside the sandbox with sandboxed clients, and its per-project permission setup
- Injected when editing a browser-runner config, before browser commands, and when a tool result or failure shows a known sandbox signature

Also injects `playwright-cli.md`, which supplements the `playwright-cli` skill without editing it (`playwright-cli install --skills` regenerates that skill and would erase local changes):

- The sandbox configs, socket permission and browser-server setup that make `playwright-cli open` work
- Injected when Claude invokes the skill, when you type `/playwright-cli`, before `playwright-cli` commands, on `.playwright/cli.config.json` edits, and on the CLI's missing-`isolated` failure

**Best for**: Projects that run browser tests or browser automation from sandboxed sessions

### Prompt Why (`prompt-why`)

A mod (a TypeScript hooks module, not a settings hook) that explains each permission prompt:

- Refuses, without a prompt, any Bash call whose only cause is Bash's own permission check (no ask rule, hook, setting, plugin or organization ceiling), telling Claude to try a different call; Bash asks with any other cause, and every other tool's asks, still prompt

- A toast (15 s) as each prompt appears, and a line in the theme's warning color under the call's row in the transcript (one per prompted call under a folded group's summary), naming what asked: an ask rule and the settings file holding it, a `PreToolUse` hook (with the settings and plugin hooks whose matcher covers the tool), another plugin's `tool.check` hook, a setting, an organization ceiling, the auto-mode classifier, or the tool's own check when nothing else matched
- A note Claude reads after the result of each call that needed permission (hidden from you): the cause, Claude Code's full reason, and whether a dialog appeared or a `PermissionRequest` hook answered
- `/prompt-why [count]` lists the last asks in full, including core's reason and whether a dialog appeared or a `PermissionRequest` hook answered in its place
- Blind spots: the standard permission dialogs draw no plugin line (only the question-card dialog does), so the toast carries it; sandbox network prompts raise no event a mod can observe; the engine folds settings hooks' answers, so a hook ask lists candidates rather than the one hook; plugin hooks are found only through `installed_plugins.json` and each plugin's `hooks/hooks.json`

**Best for**: Tracking down unexpected permission prompts

### Conversational Diagrams (`conversational-diagrams`)

A skill with a bundled renderer that lets Claude draw diagrams as part of ordinary answers:

- Claude writes a short YAML spec in `diagrams/`; the renderer does layout, routing, color, legend and lint, and writes an SVG next to it
- Types: grid (dependencies, deltas, architecture, swimlanes, flowcharts, kanban), sequence, state, ER, class, database schema and Gantt
- Rendering runs inside the sandbox with no install step; the live preview and playground are started by hand
- Source, tests and playground are in `tool/`; see the [plugin README](plugins/conversational-diagrams/README.md)

**Best for**: Explaining structure, order, ownership or change in conversation. Requires Node 20+

### Inline Images (`inline-images`)

A mod (a TypeScript hooks module, plus one settings hook that runs after compactions) that draws the images in Claude's responses as pictures in Ghostty, kitty, and other terminals Claude Code can draw images in. Elsewhere, the image's description and path are shown.

- Syntax: `![alt](path "title")`, `![alt](<path with spaces>)`, `![alt][ref]`, `![ref][]`, `![ref]`, and linked images `[![alt](path)](url)`; fenced blocks, code spans, and escaped `\![` are left alone. HTML `<img>` tags are not drawn
- Placement: an image on a line of its own is drawn in its place; one inside a sentence, list item, or table is drawn after that block, which keeps its text
- Sources: relative, absolute, `~/`, and `file://` paths, and base64 `data:` URLs
- Formats: PNG, JPEG, GIF (first frame), and BMP, up to 32 MB. WebP and SVG are not decoded, and JPEG orientation tags are ignored. Claude Code accepts 2 MiB of image data per message, so larger images are scaled down
- Web images are **not** downloaded by default: a URL Claude writes can carry data to whoever runs the host, so a prompt injection could use an image to leak it. List the hosts you trust in `webImageHosts` (`example.com`, `*.example.com`, or `*`); only `https` is used, and every redirect must also lead to a listed host
- Size: an image is drawn at its full size in pixels, and shrunk only to fit the width of the message and the height of the screen above the prompt. `maxRows` sets a lower or higher limit on the height
- Claude is told that its images are drawn, and in which formats, when a terminal session starts, when the plugin is reloaded or enabled, and after `/clear`, `/resume`, and every compaction

`hooks/decoder.wasm` is built from `decoder/decoder.c` and the public-domain [stb](https://github.com/nothings/stb) libraries by `decoder/build.sh` (Debian packages: `clang lld wasi-libc libclang-rt-dev-wasm32 libstb-dev`). It imports nothing, so it can reach only the bytes it is handed. Run the tests with `claude plugin test plugins/inline-images`.

**Best for**: Seeing charts, screenshots, and diagrams in the response that mentions them

## Installation

### 1. Add this marketplace to Claude Code

```bash
/plugin marketplace add /Users/igor/Documents/dev/cc-plugins
```

### 2. Install plugins you need

Install one or more plugins:

```bash
/plugin install core-context@cc-plugins
/plugin install python@cc-plugins
/plugin install typescript@cc-plugins
/plugin install rust@cc-plugins
/plugin install golang@cc-plugins
/plugin install gha@cc-plugins
/plugin install fish@cc-plugins
/plugin install tf@cc-plugins
```

### 3. Enable plugins in your projects

Navigate to a project directory and enable the relevant plugin:

```bash
cd ~/my-python-project
/plugin enable python
```

Or enable globally if you want guidelines available in all sessions:

```bash
/plugin enable python --global
```

## How It Works

Each plugin contains:

- A `SessionStart` hook that runs when you start a session and injects the plugin's `CLAUDE_.md` pointer.
- A `PreToolUse` hook (`scripts/<name>-context-inject.py`) that fires on `Edit`/`Write`/`NotebookEdit` (and `Bash` for `core-context`). It reads the plugin's `contexts/rules.json`, matches the edited file's extension / path / project markers (or the command, for Bash rules), and injects the matching context file(s).
- `contexts/rules.json` — a declarative mapping of trigger conditions to context files. The injector script's **content** is byte-identical across all plugins (it derives everything from `${CLAUDE_PLUGIN_ROOT}`); only its **filename** differs per plugin — Claude Code deduplicates hook commands per event by command name, so each copy must be uniquely named (the same reason the `<name>-session-start.py` scripts are). Only `rules.json` varies in substance. The exception is `browser-context-inject.py`, a superset of the shared script: it also handles `UserPromptSubmit` and `Skill` calls, through the extra rule keys `events`, `skill_regex` and `prompt_regex`.

**Deduplication**: before injecting, the injector script streams the conversation transcript and skips any context already loaded since the last compaction boundary. It recognizes prior injections (by the `Contents of <path>:` sentinel) as well as cases where the model already read the file itself — via the `Read` tool (relative paths resolved against the transcript entry's own `cwd`) or a Bash pager command (`cat`/`head`/`tail`/`less`/`more`/`bat`) naming the file. Any hook failure exits cleanly without blocking the tool call.

When you edit a matching file in a project with an enabled plugin, Claude automatically receives the relevant coding guidelines without any manual intervention.

## Usage Tips

- **Enable project-specific plugins**: Use `/plugin enable <name>` in each project directory to only inject relevant guidelines
- **Check active plugins**: Use `/plugin list` to see which plugins are enabled
- **Verify hook execution**: Enable verbose mode (Ctrl+O) to see the `SessionStart` hook output
- **Update plugins**: Use `/plugin update <name>@cc-plugins` to get the latest guidelines

## Development

To modify or add plugins:

```
   plugins/<name>/
   ├── CLAUDE_.md                  # SessionStart pointer; lists additional contexts for progressive disclosure
   ├── contexts/
   │   ├── conventions.md          # Coding conventions
   │   ├── engineering.md          # Engineering practices (optional)
   │   ╰── rules.json              # Declarative trigger→context map for the PreToolUse hook
   ├── hooks/
   │   ╰── hooks.json              # Hook configuration (SessionStart + PreToolUse)
   ╰── scripts/
       ├── <name>-session-start.py  # SessionStart script (unique name per plugin)
       ╰── <name>-context-inject.py # PreToolUse injector (unique name, byte-identical content)
```

3. After changes, validate:
   ```bash
   /plugin validate .
   ```

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

Individual plugin content is based on community best practices, official documentation, and established coding conventions.
