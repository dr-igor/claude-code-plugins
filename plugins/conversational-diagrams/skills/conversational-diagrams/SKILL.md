---
name: conversational-diagrams
description: Draw quick diagrams in everyday work from a short YAML spec, rendered to an SVG file. Use by default, without being asked, whenever an answer explains structure, order, ownership, state or change (ticket dependencies, PR or redesign deltas, architecture, data flow, swimlanes, flowcharts, kanban, story maps, sequence, state, ER, class, database schema, Gantt), and whenever the user asks to see, map, sketch or diagram something. Prefer it over diagram-design in conversation; that one is for polished, branded or published visuals and types missing here.
---

You write what the diagram means; the tool does layout, routing, color and legend. Draw without asking, unless a sentence or small table says the same.

1. Write `diagrams/<topic>.yaml` in the project, or edit the one already there. Commit it only if asked.
2. Run `node "${CLAUDE_SKILL_DIR}/scripts/conversational-diagrams.mjs" render diagrams/<topic>.yaml` (this skill's folder). It lints and writes the SVG next to the spec. The `show` and `watch` commands need a local port, which the sandbox blocks; leave them to the user.
3. Fix what it prints in at most two rounds, then report what remains. `[restructure]` means rearrange (swap boxes, move one to its partner's other side, flip direction, split); new gaps only move the problem.
4. Reply with the finding, the SVG's absolute path and only what the diagram doesn't show. Don't open the SVG.

**Every spec:** `title` states the finding as a sentence; `focus: [ids]` (orange) marks only what it claims. `subtitle`: scope and axes. `legend: {"->": meaning}` names lines; the rest is automatic. `notes: [text]`: what can't be drawn. Quote strings with `: `, `#` or a leading symbol.

## grid (default)

```yaml
title: "Cutover waits on an unplanned FX fix"
cols: { axis: EPIC, items: [LEDGER, API] }
rows: auto
focus: critical
legend: { "->": must finish before }
nodes:
  L1: { col: LEDGER, title: Backfill, status: progress, owner: BM, pips: 2 }
  L2: { col: LEDGER, title: FX drift, status: discovered, pips: 3 }
  L3:
    { col: LEDGER, title: Reconcile, status: blocked, pips: 3, after: [L1, L2] }
  A1: { col: API, title: Cutover, status: todo, pips: 1, after: L3 }
edges: ["L1 ..> L2 [discovered]"]
```

| For | rows | cols | Use |
| --- | --- | --- | --- |
| Tickets | `auto` | epic | `focus: critical` = longest path by `pips` |
| Delta | layer | domain | delta statuses; a changed call = a `[removed]` and an `[added]` edge |
| Architecture, data flow | layer, stage | domain, role | `band: true` spans all lanes; `chips: [in, out]` |
| Swimlane | actor | step | `flow: right`, `badge: 2.5 d` |
| Flowchart | `auto` | decider | `tag: decision` |
| Kanban, story map | priority, release | stage, activity | no edges |

- Always list the lanes (the groups): `cols`, or `rows` with `flow: right`. Nodes name their `col` and `row`, except on an `auto` axis (no cycles).
- Node: `title sub tag status owner pips badge chips note risk span band after`. `owner: null` = unassigned; `risk: true` = warning sign (explain in `note`).
- Status: `todo progress review blocked done discovered`; delta: `same added modified removed moved ghost`; custom: `statuses: {live: {color: teal}}`.
- Edge: `"a, b -> c : label [added]"`. `->` main, `..>` secondary, `=>` focus.

## Text types

`body` uses Mermaid's notation, without styling, nested states or namespaces.

```yaml
type: sequence
title: "An expired token costs a round trip"
body: |
  C->>+API: GET /item
  API-->>-C: 401
  focus extra trip
    C->>+Auth: POST /token
    Auth-->>-C: token
  end
```

```yaml
type: gantt
title: "Design review gates the build"
body: |
  section Design
  Review :crit, a1, 2026-05-23, 8d
  API :active, b1, 2026-05-16, 30d
  a1 => b1 : must clear first
```

## Placed types: er, class, state, schema

You place every box, in 8 px units: `at X Y` or `below|above|right-of|left-of <box> [gap][, <edge> [box2]]`. Tops or left edges align unless you name `right`, `bottom` or `center`. Center the most connected box with partners in its row or column; fold long chains. A labeled edge needs a gap of about 6 + 0.8 per character. `exits: {"A>B": bottom top}` picks sides.

```yaml
type: er
title: "ArticleTag links tags to articles"
place:
  {
    Article: at 0 0,
    ArticleTag: right-of Article 16,
    Tag: right-of ArticleTag 16,
  }
evidence: [ArticleTag.tag_id]
body: |
  Article ||--o{ ArticleTag : tagged
  Tag ||--o{ ArticleTag : labels
  ArticleTag {
    uuid tag_id FK
  }
```

```yaml
type: class
title: "Payments sees only the interface"
place: { Payments: at 0 0, Method: right-of Payments 12, Card: below Method 8 }
focus: [Method]
body: |
  class Method {
    <<interface>>
    +pay(sum: Money)
  }
  Payments ..> Method : uses
  Method <|.. Card
```

```yaml
type: state
title: "Failed payments retry"
place:
  {
    start: at 0 0,
    Pending: "right-of start 6, center",
    Retry: right-of Pending 16,
  }
body: |
  [*] --> Pending
  Pending --> Retry : charge fails
  Retry --> Pending : under 3 tries
```

`[*]` is placed as `start` or `end`. Every transition needs its event.

```yaml
type: schema
title: "Deleting an order deletes its items"
place: { orders: at 0 0, items: right-of orders 22 }
tables:
  orders: [id uuid PK]
  items: [id uuid PK, order_id uuid FK]
fks: [items.order_id -> orders.id: ON DELETE CASCADE]
```

Put referencing tables on the right. `evidence` tints rows that prove the title.

Split beyond 9 er or state boxes, 7 classes, 5 tables, 5 participants, 12 messages or 12 tasks.
