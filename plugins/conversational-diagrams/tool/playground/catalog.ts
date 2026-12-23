export type TypeId = "grid" | "sequence" | "er" | "class" | "schema" | "state" | "gantt";

export interface Example {
  id: string;
  name: string;
  blurb: string;
}
export interface TypeDoc {
  id: TypeId;
  name: string;
  use: string;
  layout: string;
  examples: Example[];
}

export const CATALOG: TypeDoc[] = [
  {
    id: "grid",
    name: "Grid",
    use: "Boxes on two declared axes: lanes for grouping, ranks for order. One type covers dependency graphs, deltas, swimlanes, architecture, data flow, boards and story maps.",
    layout: "The renderer lays it out from the row and column you give each node.",
    examples: [
      { id: "minimal/grid", name: "Smallest grid", blurb: "Three nodes. Rows are ranked from the edges, so only columns are declared." },
      { id: "deps", name: "Dependency graph", blurb: "20 tickets. Rows rank themselves by the longest chain above; focus: critical finds the long pole." },
      { id: "delta", name: "Architecture delta", blurb: "Before and after in one view. Status carries the change, and each note becomes a ledger entry." },
      { id: "swimlane", name: "Swimlane", blurb: "flow: right turns lanes into rows and steps into columns." },
      { id: "architecture", name: "Architecture", blurb: "band: true stretches a shared layer across every lane." },
      { id: "dataflow", name: "Data flow", blurb: "chips show the format going in and coming out; span covers two lanes." },
      { id: "flowchart", name: "Flowchart", blurb: "Yes and no as edge labels, with the accented path written as =>." },
      { id: "kanban", name: "Kanban board", blurb: "No edges at all: owner, pips and badge carry the content." },
      { id: "storymap", name: "Story map", blurb: "Statuses declared in the spec stand for release slices." },
      { id: "statuses", name: "Status reference", blurb: "Every built-in status, and two custom ones." },
      { id: "edges", name: "Edge reference", blurb: "Every way to write an edge." },
    ],
  },
  {
    id: "sequence",
    name: "Sequence",
    use: "Who calls whom, in what order.",
    layout: "The renderer lays it out: one lifeline per participant in the order you name them, one row per message.",
    examples: [
      { id: "minimal/sequence", name: "Smallest sequence", blurb: "Two participants, named by using them." },
      { id: "sequence", name: "Token refresh", blurb: "Activation bars, an alt block, and a focus block that brackets the finding." },
    ],
  },
  {
    id: "er",
    name: "Entity relationship",
    use: "Entities, their fields and the cardinality between them.",
    layout: "You position each box with place; the renderer sizes the boxes and routes the edges.",
    examples: [
      { id: "minimal/er", name: "Smallest ER", blurb: "One relationship line is a complete body." },
      { id: "er", name: "Blog", blurb: "place puts Tag beside Article and the join table below it. Try changing a gap number." },
    ],
  },
  {
    id: "class",
    name: "UML class",
    use: "Classes, members and how they depend on each other.",
    layout: "You position each box with place; the renderer sizes the boxes and routes the edges.",
    examples: [
      { id: "minimal/class", name: "Smallest class diagram", blurb: "An interface and two implementations." },
      { id: "class", name: "Payments", blurb: "Boxes align to each other's edges; exits picks the side an edge leaves by." },
    ],
  },
  {
    id: "schema",
    name: "Database schema",
    use: "Physical tables: SQL types, keys, indexes and what a delete does.",
    layout: "You position each table with place; foreign keys attach column to column.",
    examples: [
      { id: "minimal/schema", name: "Smallest schema", blurb: "Two tables and one cascading foreign key." },
      { id: "schema", name: "Orders subsystem", blurb: "A CASCADE key takes the accent. Tables named billing.x get a group frame." },
    ],
  },
  {
    id: "state",
    name: "State machine",
    use: "The states something can be in and what moves it between them.",
    layout: "You position each state with place, and the [*] dots as start and end; the renderer routes the transitions.",
    examples: [
      { id: "minimal/state", name: "Smallest state machine", blurb: "Two states and a way back." },
      { id: "state", name: "Order lifecycle", blurb: "focus on two states accents the loop between them." },
    ],
  },
  {
    id: "gantt",
    name: "Gantt",
    use: "Work against calendar dates.",
    layout: "The renderer lays it out: one row per task, phases as bands, and links drawn from finish to start.",
    examples: [
      { id: "minimal/gantt", name: "Smallest Gantt", blurb: "One section, two overlapping tasks." },
      { id: "gantt", name: "Product launch", blurb: "done, active and crit tasks, with the gate drawn as a link." },
    ],
  },
];

export const EXAMPLES = CATALOG.flatMap((t) => t.examples.map((e) => ({ ...e, type: t })));
export const slug = (id: string) => id.replace("/", "-");
