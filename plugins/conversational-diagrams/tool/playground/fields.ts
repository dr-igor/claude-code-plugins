import type { TypeId } from "./catalog.ts";

export type Scope = "spec" | "axis" | "node" | "edge" | "status";
export interface Field {
  key: string;
  scope: Scope;
  types: TypeId[];
  value: string;
  doc: string;
  required?: boolean;
  see: Partial<Record<TypeId | "*", string>>;
}

const ALL: TypeId[] = ["grid", "sequence", "er", "class", "schema", "state", "gantt"];
const BODY: TypeId[] = ["sequence", "er", "class", "state", "gantt"];
const PLACED: TypeId[] = ["er", "class", "schema", "state"];
const ROWS: TypeId[] = ["er", "class", "schema"];
const G: TypeId[] = ["grid"];

export const FIELDS: Field[] = [
  { key: "title", scope: "spec", types: ALL, required: true, value: "text", doc: "The finding, as a sentence. It is drawn as the headline.", see: { grid: "deps", sequence: "sequence", er: "er", class: "class", schema: "schema", state: "state", gantt: "gantt" } },
  { key: "type", scope: "spec", types: ALL, value: "grid | sequence | er | class | schema | state | gantt", doc: "Which kind of diagram this is. Leave it out for grid.", see: { sequence: "sequence", er: "er", class: "class", schema: "schema", state: "state", gantt: "gantt" } },
  { key: "subtitle", scope: "spec", types: ALL, value: "text", doc: "Context under the title: scope, counts, what the axes mean.", see: { grid: "deps", sequence: "sequence", er: "er", class: "class", schema: "schema", state: "state", gantt: "gantt" } },

  { key: "flow", scope: "spec", types: G, value: "down | right", doc: "Direction of order. down (default): ranks are rows and lanes are columns. right swaps them.", see: { "*": "swimlane" } },
  { key: "cols", scope: "spec", types: G, value: "[A, B] or {axis, items, sub}", doc: "The columns. With flow: down these are the lanes and must be listed.", see: { "*": "delta" } },
  { key: "rows", scope: "spec", types: G, value: "[A, B] or {axis, items, sub} or auto", doc: "The rows. With flow: down these are the ranks; auto (the default) ranks each node by the longest chain of -> edges above it.", see: { "*": "delta" } },
  { key: "fit", scope: "spec", types: G, value: "equal | content", doc: "equal (default) makes every lane as wide as the widest. content sizes each lane to its own cells.", see: { "*": "statuses" } },
  { key: "nodes", scope: "spec", types: G, value: 'map of id: {…} or id: "Title"', doc: "The boxes. Ids shaped like a ticket (S1, PAY-12) are drawn on the box; other ids are not.", see: { "*": "deps" } },
  { key: "edges", scope: "spec", types: G, value: "list of edge strings or maps", doc: "The connectors. a -> b is the main relation, a ..> b a secondary one, a => b an accented one. Commas fan in or out, a colon starts a label and [status] at the end colors it.", see: { "*": "edges" } },
  { key: "focus", scope: "spec", types: ALL, value: "[ids], or critical in a grid", doc: "What to accent in orange: boxes, participants or tasks. In a grid or a state diagram, edges between two focus boxes are accented too. In a grid, critical picks the longest remaining path by pips.", see: { grid: "deps", er: "er", class: "class", state: "state" } },
  { key: "statuses", scope: "spec", types: G, value: "map of name: {color, label, dashed, dim}", doc: "Statuses of your own, beside the twelve built in.", see: { "*": "storymap" } },
  { key: "pips_max", scope: "spec", types: G, value: "number", doc: "How many dots the pips scale has. Default 3.", see: { "*": "statuses" } },

  { key: "place", scope: "spec", types: PLACED, required: true, value: "map of box: clause", doc: "Position of each box in units of 8 px: at X Y, or below | above | right-of | left-of another box, then a gap and the edge to align. In a state diagram the [*] dots are start and end.", see: { er: "er", class: "class", schema: "schema", state: "state" } },
  { key: "exits", scope: "spec", types: PLACED, value: '"From>To": side [side]', doc: "The side an edge leaves by, and optionally the side it enters by: top, bottom, left, right or any.", see: { class: "class" } },
  { key: "tables", scope: "spec", types: ["schema"], required: true, value: "map of table: [column type chips]", doc: "Each column is a name, a SQL type and any of PK, FK, UQ, NN. A name like billing.invoices groups by schema.", see: { "*": "schema" } },
  { key: "fks", scope: "spec", types: ["schema"], value: "a.col -> b.col : ON DELETE …", doc: "Foreign keys, attached column to column. ON DELETE CASCADE takes the accent and tints the child table.", see: { "*": "schema" } },
  { key: "indexes", scope: "spec", types: ["schema"], value: "map of table: [index names]", doc: "Indexes worth showing under a table.", see: { "*": "schema" } },
  { key: "body", scope: "spec", types: BODY, required: true, value: "text, one statement per line", doc: "The diagram itself. The lines each type reads are listed under Body lines.", see: { sequence: "sequence", er: "er", class: "class", state: "state", gantt: "gantt" } },
  { key: "evidence", scope: "spec", types: ROWS, value: "[Box.field]", doc: "Rows that carry the title's finding; they are tinted.", see: { er: "er" } },
  { key: "tags", scope: "spec", types: ["er", "schema", "sequence"], value: "map of box: text", doc: "A short role label in the header of a box or participant. An entity made only of foreign keys is tagged JOIN by itself.", see: { er: "er", sequence: "sequence" } },
  { key: "legend", scope: "spec", types: ALL, value: "map of key: text, or a list", doc: "The legend builds itself from what is drawn. A map renames entries (a status, ->, ..>, focus, pips, badge, crit, call). For types with a body, a list adds entries.", see: { grid: "deps", er: "er", class: "class", state: "state", gantt: "gantt" } },
  { key: "notes", scope: "spec", types: ["grid", ...BODY, "schema"], value: "list of text", doc: "Numbered notes about the whole diagram, under it (beside it in a grid, after the nodes' own notes).", see: { er: "er" } },

  { key: "axis", scope: "axis", types: G, value: "text", doc: "Name of the axis, such as EPIC or LAYER.", see: { "*": "deps" } },
  { key: "items", scope: "axis", types: G, value: "[A, B] or auto", doc: "The labels, in order. Only the rank axis may be auto.", see: { "*": "deps" } },
  { key: "sub", scope: "axis", types: G, value: "map of label: text", doc: "A second line for a lane label, such as the owning team.", see: { "*": "delta" } },

  { key: "title", scope: "node", types: G, value: "text", doc: "Name on the box. Defaults to the id.", see: { "*": "deps" } },
  { key: "row", scope: "node", types: G, value: "a row label", doc: "Which row the node sits in. Leave it out when rows are auto.", see: { "*": "delta" } },
  { key: "col", scope: "node", types: G, value: "a column label", doc: "Which column the node sits in. Nodes that share a cell sit side by side.", see: { "*": "delta" } },
  { key: "after", scope: "node", types: G, value: "id or [ids]", doc: "Shorthand for a -> edge into this node.", see: { "*": "deps" } },
  { key: "status", scope: "node", types: G, value: "a status name", doc: "Sets the color, outline and small caps label.", see: { "*": "delta" } },
  { key: "sub", scope: "node", types: G, value: "text", doc: "Detail line in mono: tech, team or file.", see: { "*": "delta" } },
  { key: "tag", scope: "node", types: G, value: "text", doc: "Classifier in caps above the title, such as RULE or EXT.", see: { "*": "swimlane" } },
  { key: "chips", scope: "node", types: G, value: "[in, out]", doc: "Input and output types. Each distinct value gets a color and a legend entry; null leaves one side empty.", see: { "*": "dataflow" } },
  { key: "owner", scope: "node", types: G, value: "initials or null", doc: "Initials in a badge. null draws a dashed red question mark for unassigned.", see: { "*": "deps" } },
  { key: "pips", scope: "node", types: G, value: "number", doc: "A small quantity as dots, such as an estimate.", see: { "*": "deps" } },
  { key: "badge", scope: "node", types: G, value: "text", doc: "A short count or duration pill, such as 3/4 or 2.5 d.", see: { "*": "swimlane" } },
  { key: "risk", scope: "node", types: G, value: "true", doc: "Red warning triangle.", see: { "*": "delta" } },
  { key: "note", scope: "node", types: G, value: "text", doc: "Numbered marker on the box and an entry in the ledger at the right.", see: { "*": "delta" } },
  { key: "span", scope: "node", types: G, value: "number", doc: "Stretch over this many lanes, starting at the node's own.", see: { "*": "delta" } },
  { key: "band", scope: "node", types: G, value: "true", doc: "Stretch over every lane.", see: { "*": "architecture" } },

  { key: "from", scope: "edge", types: G, value: "id", doc: "Where the edge starts.", see: { "*": "edges" } },
  { key: "to", scope: "edge", types: G, value: "id", doc: "Where the edge ends.", see: { "*": "edges" } },
  { key: "kind", scope: "edge", types: G, value: "solid | dashed | focus", doc: "Same as ->, ..> and =>.", see: { "*": "edges" } },
  { key: "label", scope: "edge", types: G, value: "text", doc: "Text on the edge. In a string, write it after a colon.", see: { "*": "edges" } },
  { key: "status", scope: "edge", types: G, value: "a status name", doc: "Colors the edge. In a string, write it last in square brackets.", see: { "*": "edges" } },

  { key: "color", scope: "status", types: G, value: "gray light blue purple red green amber teal, or #hex", doc: "Color of the outline and label.", see: { "*": "statuses" } },
  { key: "label", scope: "status", types: G, value: "text", doc: "Text on the box and in the legend. Defaults to the name.", see: { "*": "statuses" } },
  { key: "dashed", scope: "status", types: G, value: "true", doc: "Dashed outline, for anything provisional.", see: { "*": "statuses" } },
  { key: "dim", scope: "status", types: G, value: "true", doc: "Muted title and fill, for anything in the background.", see: { "*": "statuses" } },
];

export const BODY_LINES: Partial<Record<TypeId, { write: string; doc: string }[]>> = {
  sequence: [
    { write: "participant C as Client", doc: "Names a lifeline and fixes its place in the row. Optional: a participant also appears the first time a message uses it. actor draws a rounded head." },
    { write: "C->>API: GET /user", doc: "A call: solid line, filled head." },
    { write: "API-->>C: 200", doc: "A return: dashed line, filled head." },
    { write: "C-)Log: page viewed", doc: "Async, no reply expected: dashed line, open head." },
    { write: "API-xC: timeout", doc: "A message that never arrives." },
    { write: "C->>+API: start\nAPI-->>-C: done", doc: "+ starts an activation bar on the receiver; - ends the sender's. activate X and deactivate X do the same on their own line." },
    { write: "alt cached\n  API-->>C: hit\nelse not cached\n  API-->>C: miss\nend", doc: "A frame with a guard per branch. opt, loop and break take one branch; par continues with and, critical with option." },
    { write: "focus 1 extra round trip\n  C->>API: retry\n  API-->>C: 200\nend", doc: "Marks the finding: the messages turn orange and a bracket at the right carries the label." },
    { write: "Note over C,API: same region", doc: "A note across lifelines. left of X and right of X put it beside one." },
    { write: "autonumber", doc: "Numbers the messages." },
  ],
  er: [
    { write: "Author ||--o{ Article : writes", doc: "A relationship. Ends: || exactly one, |o or o| zero or one, }o or o{ zero or more, }| or |{ one or more. .. in place of -- is non-identifying." },
    { write: "Article {\n  uuid id PK\n  uuid author_id FK\n  text slug UK\n}", doc: "An entity with its fields: type, name, then any of PK, FK and UK." },
    { write: "Article[Blog post]", doc: "A display name for an entity." },
  ],
  class: [
    { write: "class Exporter {\n  <<interface>>\n  +write(rows: Row[]) void\n  -path: String\n}", doc: "A class with members. + public, - private, # protected, ~ package. A trailing * is abstract, $ static." },
    { write: "class List~T~", doc: "A generic class, drawn as List<T>." },
    { write: "Exporter <|.. CsvExporter", doc: "Implements. <|-- inherits." },
    { write: 'Order "1" *-- "1..*" OrderLine : has', doc: "Composition, with multiplicity and a label. o-- is aggregation." },
    { write: "Service --> Order : charges", doc: "Association. ..> is a dependency." },
  ],
  state: [
    { write: "[*] --> Open", doc: "The start dot. Place it as start." },
    { write: "Open --> Closed : resolve", doc: "A transition and the event that triggers it. A state may loop back to itself." },
    { write: "Closed --> [*]", doc: "The end dot. Place it as end." },
    { write: "Open : waiting for an answer", doc: "A detail line under the state's name." },
    { write: 'state "Waiting on customer" as Waiting', doc: "A longer name for a state." },
    { write: "state ok <<choice>>", doc: "A decision, drawn as a diamond. <<fork>> and <<join>> draw a bar." },
  ],
  gantt: [
    { write: "section Design", doc: "Starts a phase band." },
    { write: "Wireframes :done, b1, 2026-04-23, 2026-05-08", doc: "A task: tags, id, start, end. Tags are done, active, crit and milestone; no tag means to do. The bar ends at the start of its end date." },
    { write: "Prototype :b2, 2026-05-08, 10d", doc: "A duration in place of an end date: m, h, d or w. Times are written 2026-05-08 14:30." },
    { write: "Build :b4, 2026-05-08, 5d\nTest :b3, after b4, 1w", doc: "Starts when another task finishes, and draws the link." },
    { write: "Design :a, 2026-05-01, 9d\nBuild :b, 2026-05-04, 9d\na => b : must clear first", doc: "A link between task ids, with a label. -> is plain, => accented, ..> dashed. The renderer warns when the second task ends before the first." },
    { write: "excludes weekends", doc: "Durations skip weekends, which are shaded. Dates can be excluded too." },
    { write: "today 2026-05-20", doc: "A dashed line at a date." },
  ],
};

export const SCOPES: Record<Scope, { heading: string; intro: string; path: string }> = {
  spec: { heading: "Spec fields", intro: "Top level of the file.", path: "" },
  axis: { heading: "Axis fields", intro: "Inside rows or cols, when written as a map.", path: "rows, cols" },
  node: { heading: "Node fields", intro: "Inside each entry of nodes.", path: "nodes.<id>" },
  edge: { heading: "Edge fields", intro: "Inside an entry of edges, when written as a map instead of a string.", path: "edges[n]" },
  status: { heading: "Status fields", intro: "Inside each entry of statuses.", path: "statuses.<name>" },
};

export function fieldAt(path: (string | number)[], type: string): Field | undefined {
  const [a, , c] = path;
  const pick = (scope: Scope, key: unknown) => FIELDS.find((f) => f.scope === scope && f.key === key && (f.types as string[]).includes(type));
  if (a === "nodes" && c !== undefined) return pick("node", c) ?? pick("spec", a);
  if (a === "edges" && c !== undefined) return pick("edge", c) ?? pick("spec", a);
  if (a === "statuses" && c !== undefined) return pick("status", c) ?? pick("spec", a);
  if ((a === "rows" || a === "cols") && typeof path[1] === "string") return pick("axis", path[1]) ?? pick("spec", a);
  return pick("spec", a);
}
