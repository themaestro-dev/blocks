import type { Column, Dashboard, Panel } from "@themaestro/dashboards/definition";

/** A row as a query gives it. */
export type Row = Record<string, unknown>;

/**
 * One panel as `resolveDashboard` of `@themaestro/dashboards` gives it, declared here from the definition's types
 * alone so that nothing of the server side reaches a browser bundle. It is plain data and crosses from a server
 * to a client component as it is.
 */
export type ResolvedPanel =
  | { panel: Panel; columns: Column[]; rows: Row[]; error?: undefined }
  | { panel: Panel; columns: Column[]; error: string; rows?: undefined };

/** What `resolveDashboard` gives. */
export interface ResolvedDashboard {
  definition: Dashboard;
  /** In the definition's order. */
  panels: ResolvedPanel[];
}

/** The words the package itself puts on the page. A product in another language gives its own. */
export interface Labels {
  /** The button that shows the table of a panel's figures. */
  table: string;
  /** The label of a chart: it is followed by what the table holds. */
  chart: string;
  /** The label a chart's canvas has, given the panel's title: it says that the table holds the figures. */
  chartDescription: (title: string) => string;
  /** The waterfall's running figure. */
  running: string;
  /** The band's name in a legend. */
  range: string;
  /** What a panel says when its kind cannot be drawn from its rows. */
  cannotDraw: string;
  /** What a panel says when some of its figures are missing and so are not drawn; the table shows them blank. */
  missing: string;
  /** A Sankey whose flows form a loop. */
  loop: string;
  /** What a panel says when its query gave no row. */
  noRows: string;
}

export const DEFAULT_LABELS: Labels = {
  table: "Table",
  chart: "Chart",
  chartDescription: (title) => `${title}. The table below holds its figures.`,
  running: "Running figure",
  range: "Range",
  cannotDraw: "This panel cannot be drawn.",
  missing: "Some figures are missing, and are not drawn.",
  loop: "This panel cannot be drawn: a Sankey cannot draw a loop, and its flows run in one. Its figures are in the table.",
  noRows: "There are no rows.",
};

/** Whatever of ECharts' option the package builds: plain data and the package's own functions. */
export type ChartOption = Record<string, unknown>;

/** The figures of a panel as a table: formatted as the chart formats them. */
export interface TableData {
  headers: string[];
  rows: string[][];
}

/** What a kind makes of a panel: the ECharts option (none where it cannot draw), a notice, and the table. */
export interface Built {
  option: ChartOption | null;
  notice?: string;
  table: TableData;
}
