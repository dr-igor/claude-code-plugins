# Diagram spec v0

One YAML file per diagram. The agent declares meaning; the renderer owns geometry, type, color and connectors.

## Common fields

| Field | Required | Meaning | Mechanism |
|---|---|---|---|
| `type` | no | `grid` (default), `sequence`, `er`, `class`, `state`, `gantt`, `schema` | G |
| `title` | yes | The finding, as a sentence ("The long pole is the ledger…"), not the topic | I |
| `subtitle` | no | Context line: scope, counts, what the axes mean | I, L |
| `legend` | no | Overrides for auto legend text, keyed by status, `->`, `..>`, `focus`, `pips`, `badge`, `risk`, `owner`, `unassigned`, chip value, `notes` (ledger heading) | I |
| `statuses` | no | Custom statuses: `name: {color: blue, label: "in flight", dashed: true, dim: true}` | E |

Palette names: `gray light blue purple red green amber teal`. Orange is reserved for `focus`.

## `type: grid`

Lanes (grouping) and ranks (sequence) get perpendicular axes. Every lane gets an equal, full-extent region, filled or not.

| Field | Meaning | Mechanism |
|---|---|---|
| `flow` | `down` (default): ranks are rows, lanes are columns. `right`: ranks are columns, lanes are rows | B |
| `rows`, `cols` | `[A, B]` or `{axis: NAME, items: [A, B] \| auto, sub: {A: "@team"}}`. The rank axis may be `auto` (rank = longest chain of `->` edges above the node). The lane axis is always declared | A, B |
| `fit` | `equal` (default): every lane as wide as the widest. `content`: lanes sized to their cells | A |
| `focus` | `[ids]` (edges between two focus nodes are accented too) or `critical` (longest remaining path by `pips`, done = 0) | H |
| `pips_max` | Scale for `pips` (default 3) | K |
| `nodes` | Map of `id: {…}` or `id: "Title"` | |
| `edges` | List of strings or `{from, to, kind, label, status}`. Two edges may join the same pair (a changed call: one `[removed]`, one `[added]`) | J |
| `notes` | List of strings about the whole diagram, listed after the nodes' notes | L |

### Node fields

| Field | Meaning | Mechanism |
|---|---|---|
| `title` | Name (sans 600, the only body-size text) | C |
| `row` / `col` | Placement. With `flow: down`, `col` is the lane and `row` the rank (omit `row` when rows are `auto`) | A |
| `span: n` / `band: true` | Cover n lanes / every lane (cross-cutting services, shared buses) | F |
| `status` | Workflow: `todo progress review blocked done discovered`. Delta: `same added modified removed moved ghost`. Or a custom status | E |
| `sub` | Detail line (mono, faint): tech, owner team, file | C |
| `tag` | Caps classifier on the top line (`RULE`, `EXT`) | E |
| `chips: [in, out]` | Input and output type chips; each distinct value gets a color and a legend entry | E |
| `owner` | Initials badge; `null` shows a dashed red `?` (unassigned) | E |
| `pips` | Small quantity (estimate) as dots | K |
| `badge` | Short count or duration pill (`3/4`, `2.5 d`) | K |
| `risk: true` | Red warning triangle; the sentence goes in `note` | H |
| `note` | Numbered marker on the node and an entry in the ledger | L |
| `after: [ids]` | Shorthand for incoming `->` edges | |

Ids with the shape of a ticket key (`S1`, `PAY-12`) are shown on the node; other ids are internal.

Lint: an edge label with no clear spot (it would be cut off by a box or another label).

### Edge strings

```
"a -> b"                 solid: the main relation (set its meaning in legend["->"])
"a ..> b"                dashed: a secondary relation (legend["..>"])
"a => b"                 accented (focus)
"a, b -> c, d"           fan-in / fan-out
"gw -> idsvc : JWKS [added]"   label after ':', status in [..] colors the edge
```

## Types with a `body`

`sequence`, `er`, `class`, `state` and `gantt` are written as text, one statement per line. The notation follows Mermaid's for the lines below, so it needs no learning; the tool parses and draws it itself, and any other line is an error that says what to write instead. `%%` starts a comment.

| Field | Types | Meaning |
|---|---|---|
| `body` | all five | The diagram, required |
| `place`, `exits` | er, class, state | Box placement, required (see below) |
| `focus` | all five | Entity, class, state, participant or task ids to accent. In a state diagram, transitions between two focus states are accented too |
| `evidence` | er, class | Rows that carry the title's finding, as `Entity.field` or `Class.member`; tinted, name in accent |
| `tags` | er, sequence | Short role tags in a box header, e.g. `{Article: aggregate root}`. `JOIN` is automatic when every column is a foreign key |
| `legend` | all five | A map renames automatic entries (`call`, `return`, `async`, `lost`, `active`; `done`, `active`, `todo`, `crit`, `milestone`, `->`; `start`, `end`); a list adds entries: `- "text"`, `- {focus: text}`, `- {dashed: text}`, `- {green: text}` |
| `notes` | all five | List of strings, a numbered ledger under the diagram |

### `sequence`

Lifelines stand in the order they are named, each gap as wide as its widest text; every statement takes the next row.

| Line | Draws |
|---|---|
| `participant C as Client`, `actor U as User` | A lifeline; optional, a message also introduces its participants |
| `C->>R: text` / `R-->>C: text` | Call (solid) / return (dashed) |
| `C-)R: text` / `C-xR: text` | Async (open head) / never arrives |
| `C->>+R: …`, `R-->>-C: …` | Start an activation bar on the receiver / end the sender's; also `activate R`, `deactivate R` |
| `alt … else … end`, `opt`, `loop`, `par … and`, `critical … option`, `break` | A frame with a guard per branch |
| `focus <label> … end` | The finding: messages in the accent, and a labeled bracket on the right |
| `Note over A,B: text`, `Note left of A: …`, `Note right of A: …` | A note |
| `autonumber` | Message numbers |

Lint: more than 5 participants or 12 messages, a frame inside a frame, more than 2 branches, activation bars that never close.

### `gantt`

One row per task, names in a fixed left column, phases as equal-width bands. The renderer picks the axis from the span (minutes to years).

| Line | Draws |
|---|---|
| `section Name` | A phase band |
| `Name :tags, id, start, end` | A task. Tags: `done`, `active`, `crit`, `milestone`; none means to do. Start: `YYYY-MM-DD[ HH:mm]` or `after id [id…]`; left out, the previous task's end. End: a date (the bar ends at its start) or a duration `30m 6h 10d 2w` |
| `a -> b : label` | A link from the finish of `a` to `b`; `=>` accents it, `..>` dashes it. `after` draws one by itself. If `b` is already running when `a` finishes, the arrow lands on that date |
| `excludes weekends 2026-12-25` | Days durations skip; weekends are shaded |
| `today 2026-05-20` | A dashed line |

Lint: more than 12 tasks or 5 per section, and a link whose dates contradict it.

### `er`, `class`, `state`

| Type | Lines |
|---|---|
| er | `A \|\|--o{ B : label` (ends `\|\|` one, `\|o o\|` zero or one, `}o o{` zero or more, `}\| \|{` one or more; `..` non-identifying), `Name["Label"] {` then `type name PK, FK, UK` rows and `}` |
| class | `class Name~T~ {` with `<<interface>>`, `+method(args) Type`, `-field: Type` (`*` abstract, `$` static); `A "1" *-- "n" B : label` with `<\|--` inherits, `<\|..` implements, `*--` composition, `o--` aggregation, `-->` association, `..>` dependency |
| state | `A --> B : event`; `[*]` is the start or end dot; `A : detail`; `state "Long name" as A`; `state x <<choice>>` (also `fork`, `join`). No nested states |

Lint: associations and transitions with no label, `focus` or `evidence` that matches nothing, legend colors drawn nowhere.

## Placement: `er`, `class`, `state` and `schema`

The author places every box by its top-left corner on a grid of 8 px units, absolutely or against an edge of another box; the renderer measures the boxes, routes the edges and lints. In a state diagram the `[*]` dots are placed as `start` and `end`.

```yaml
type: class
place:
  PaymentService: at 0 0
  PaymentMethod:  right-of PaymentService 12, top
  Card:           below PaymentMethod 8, left      # left edges line up
  BankTransfer:   right-of Card 4, top
  Order:          below PaymentService 8, left
  OrderLine:      below Order 10, left
exits:
  "PaymentService>Order": bottom top               # optional: sides an edge leaves and enters by
body: |
  ...
```

| Clause | Meaning |
|---|---|
| `at X Y` | Top-left corner at (X, Y) units |
| `below\|above <box> [gap]` | Gap in units (default er/class/state 6, schema 8); aligns `left` unless `, right` or `, center` |
| `right-of\|left-of <box> [gap]` | Aligns `top` unless `, bottom` or `, center` |
| `, <edge> <box2> [±n]` | Align to another box's edge instead, optionally offset by n units |
| `<clause>; <clause>` | A later clause overrides only its own axis (below/above set y, right-of/left-of set x) |

Use one `box: clause` line per box. In a `{flow map}` a comma ends the entry, so quote clauses with an align edge there.

`measure spec.yaml` prints each box's size in units (and its resolved corner once placed) and the edges, so placement can be planned before the first render.

`exits` keys are `from>to` as `measure` lists them; values are `<side> [<side>]` with sides `top|bottom|left|right|any`.

`type: schema` is the physical schema, written as fields instead of a body:

| Field | Meaning |
|---|---|
| `place` | Required; table placement as above. `billing.invoices`-style names group by schema |
| `tables` | Map of table -> list of `column type [PK] [FK] [UQ] [NN]` |
| `fks` | List of `table.column -> table.column : ON DELETE CASCADE` (quotes optional) |
| `indexes` | Map of table -> index names worth showing |

FKs attach column to column. A `CASCADE` FK is the accent and its child table's header is tinted.

### Routing and lint

Edges are orthogonal shortest paths on a 4 px lattice: length plus a penalty per bend and per crossing, never through a box (8 px margin), never on or within 8 px of another edge, with a straight stub at each end for the glyph and end text. Ports are chosen by the search, spread 16 px apart; schema FKs leave and enter on their column's row (±8 px fan when a row is shared). The router tries several routing orders and keeps the cheapest.

Lint comes in two kinds, following the diagram-design skill's rule to restructure before nudging (SKILL.md step 6):

| Kind | Findings | Fix offered |
|---|---|---|
| Spacing | Overlaps; boxes closer than 6 units (er/class/state) or 4 (schema) when an edge joins them, 2 otherwise; a label with no clear spot | A pasteable clause, e.g. `'Article: right-of Author 18, top'`, or the gap to widen |
| `[restructure]` | Crossings; edges with more than 2 bends (er, class, state); shared strokes; an edge with no clean path | An arrangement change (swap boxes, move a box to the other side of its partner, use `exits`, split the diagram). Never a gap number |

Also linted: budgets (er and state 9 boxes, class 7 classes / 8 relationships / 5 members, schema 5 tables / 8 columns / 6 FKs), FKs without an `ON DELETE` action, and unplaced, unknown or cyclic placements (errors).

`render`, `check` and `show` remember the previous run of each spec (in `conversational-diagrams/` under the system temp directory). If a `[restructure]` warning survives a change that only moved numbers in `place`, they say so (churn); after three runs in a row with structural warnings they say to stop and report what remains.

## Renderer rules (nothing to declare)

- **C, D** Type roles are fixed: title 20/700, name 12.5/600, detail mono 10, tags caps 8.5/700. No rules inside nodes; hairlines only between meaning.
- **H** One accent (orange) for `focus`; statuses never use it.
- **I** The legend is generated from the encodings actually used, with counts per status.
- **J** Connectors: orthogonal, r = 8 corners, one port and one track per edge, tracks ordered to minimise crossings, gaps and gutters sized to their tracks, a hop on the less important edge at each remaining crossing, labels placed where they don't touch a box or another label.

## Errors

Validation reports every problem at once, with its path and a fix (`nodes.x.titel: unknown key (did you mean 'title'?)`). Problems in a body name its line, counted from the first line under `body:`.
