/**
 * What a dashboard is, as data: the types of a definition, of a product's query as a definition sees it, and the
 * rules of each kind of panel. This file imports nothing, so it is the subpath `@themaestro/dashboards/definition`
 * and nothing of the server side reaches a browser bundle that takes it.
 */

/** What a column holds. A time is given as an ISO 8601 string, a number as a finite number, a category as a string. */
export type ColumnType = "time" | "category" | "number" | "boolean";

export const COLUMN_TYPES: readonly ColumnType[] = ["time", "category", "number", "boolean"];

/** One column a query gives. For a number, `unit` is a currency code, `percent`, `count` or the product's own word. */
export interface Column {
  key: string;
  title: string;
  type: ColumnType;
  unit?: string;
}

/** The kinds of version 1. */
export type PanelKind =
  | "line"
  | "bar"
  | "stacked_bar"
  | "bar_reference"
  | "band"
  | "waterfall"
  | "sankey"
  | "tile";

export const PANEL_KINDS: readonly PanelKind[] = [
  "line",
  "bar",
  "stacked_bar",
  "bar_reference",
  "band",
  "waterfall",
  "sankey",
  "tile",
];

/**
 * What a query is as a definition and an assistant see it: no function. A product's own query adds `run`
 * (see `Query` in the package's root). `params` is a JSON Schema of an object whose properties are scalars.
 */
export interface QueryDescriptor {
  /** `[a-z][a-z0-9_.]*`. */
  name: string;
  title: string;
  description: string;
  params: Record<string, unknown>;
  columns: readonly Column[];
  /** The kinds the query may be drawn as. Absent: any kind whose columns it can give. */
  kinds?: readonly PanelKind[];
}

/**
 * Which of a query's columns a kind draws, by role. A role holding one column is a string; a role holding
 * several is an array of strings. A column is named by its `key`.
 */
export type Encode = Partial<Record<EncodeRole, string | string[]>>;

export type EncodeRole =
  | "x"
  | "y"
  | "total"
  | "reference"
  | "low"
  | "high"
  | "subtotal"
  | "source"
  | "target"
  | "value"
  | "delta"
  | "spark_x"
  | "spark_y";

/** Where a panel sits on a grid 12 columns wide. Units are grid cells. */
export interface Layout {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The query a panel draws: the product's query by name, and the parameters its schema allows. */
export interface PanelQuery {
  name: string;
  params?: Record<string, string | number | boolean>;
}

export interface Panel {
  id: string;
  title: string;
  note?: string;
  kind: PanelKind;
  query: PanelQuery;
  encode: Encode;
  layout: Layout;
}

/** A dashboard's definition: what to draw, never what the figures are. */
export interface Dashboard {
  schema: "dashboard/1";
  id: string;
  title: string;
  description?: string;
  panels: Panel[];
}

/** One role of a kind: the column types it takes, how many columns, and whether it is needed. */
export interface RoleRule {
  /** The types of column the role may be given. */
  types: readonly ColumnType[];
  /** `true`: an array of `min` to `max` columns. `false`: one column, as a string. */
  many: boolean;
  min: number;
  max: number;
  required: boolean;
  /** What the role draws, in words an assistant reads. */
  draws: string;
}

export interface KindRule {
  /** What the kind draws, in words an assistant reads. */
  draws: string;
  roles: Readonly<Partial<Record<EncodeRole, RoleRule>>>;
}

const one = (types: readonly ColumnType[], draws: string, required = true): RoleRule => ({
  types,
  many: false,
  min: required ? 1 : 0,
  max: 1,
  required,
  draws,
});

const several = (min: number, max: number, draws: string): RoleRule => ({
  types: ["number"],
  many: true,
  min,
  max,
  required: true,
  draws,
});

const AXIS: readonly ColumnType[] = ["time", "category"];

/** The kinds of version 1, and the columns each needs (the table of ADR-0091 §2.3), as data. */
export const KIND_RULES: Readonly<Record<PanelKind, KindRule>> = {
  line: {
    draws: "lines over time or categories",
    roles: {
      x: one(AXIS, "the horizontal axis: a time or a category"),
      y: several(1, 8, "one line each: 1 to 8 numbers"),
    },
  },
  bar: {
    draws: "grouped bars",
    roles: {
      x: one(AXIS, "the horizontal axis: a time or a category"),
      y: several(1, 8, "one bar each: 1 to 8 numbers"),
    },
  },
  stacked_bar: {
    draws: "stacked bars, with an optional total drawn as a line",
    roles: {
      x: one(AXIS, "the horizontal axis: a time or a category"),
      y: several(2, 8, "one stack each: 2 to 8 numbers"),
      total: one(["number"], "the total drawn as a line: a number", false),
    },
  },
  bar_reference: {
    draws: "bars, each against a reference marker",
    roles: {
      x: one(["category"], "the horizontal axis: a category"),
      y: one(["number"], "the bar: a number"),
      reference: one(["number"], "the marker each bar is read against: a number"),
    },
  },
  band: {
    draws: "lines with a shaded band between a low and a high",
    roles: {
      x: one(["time"], "the horizontal axis: a time"),
      y: several(1, 4, "one line each: 1 to 4 numbers"),
      low: one(["number"], "the band's lower edge: a number"),
      high: one(["number"], "the band's upper edge: a number"),
    },
  },
  waterfall: {
    draws: "steps up and down from a start, with subtotals from zero",
    roles: {
      x: one(["category"], "the step: a category"),
      y: one(["number"], "the step's size: a signed number"),
      subtotal: one(["boolean"], "whether the step is a subtotal drawn from zero: a boolean", false),
    },
  },
  sankey: {
    draws: "flows from sources to targets",
    roles: {
      source: one(["category"], "where a flow starts: a category"),
      target: one(["category"], "where a flow ends: a category"),
      value: one(["number"], "the size of the flow: a number"),
    },
  },
  tile: {
    draws: "one figure, its change and a sparkline",
    roles: {
      value: one(["number"], "the figure: a number"),
      delta: one(["number"], "its change: a number", false),
      spark_x: one(AXIS, "the sparkline's axis: a time or a category", false),
      spark_y: one(["number"], "the sparkline's values: a number", false),
    },
  },
};

/** The limits of a definition. */
export const LIMITS = {
  idPattern: "^[a-z0-9-]{1,64}$",
  titleMax: 120,
  descriptionMax: 500,
  noteMax: 280,
  panelsMin: 1,
  panelsMax: 24,
  gridColumns: 12,
  /** The whole definition, as JSON in UTF-8. */
  bytesMax: 64 * 1024,
  /** A query's name: `[a-z][a-z0-9_.]*`. */
  queryNamePattern: "^[a-z][a-z0-9_.]*$",
} as const;
