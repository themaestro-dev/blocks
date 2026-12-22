import type { Catalogue, Query, Row } from "./catalogue.js";
import type { Column, Dashboard, Panel } from "./definition.js";
import { formatFaults, validateDashboard, type Fault } from "./validate.js";

/** The most rows a panel is given. */
export const MAX_ROWS = 5000;

/** One panel as the reader sees it: its rows, or its own error. */
export type ResolvedPanel =
  | { panel: Panel; columns: Column[]; rows: Row[] }
  | { panel: Panel; columns: Column[]; error: string };

export interface ResolvedDashboard {
  definition: Dashboard;
  /** In the definition's order. */
  panels: ResolvedPanel[];
}

/** Thrown by `resolveDashboard` for a definition `validateDashboard` refuses. It names every fault. */
export class InvalidDashboard extends Error {
  readonly faults: readonly Fault[];
  constructor(faults: readonly Fault[]) {
    super(`The dashboard is refused, and no query was run:\n${formatFaults(faults)}`);
    this.name = "InvalidDashboard";
    this.faults = faults;
  }
}

const ISO = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?)?)?$/;

/** Whether a text is an ISO 8601 calendar date or date and time: `2026`, `2026-12`, `2026-12-22`, `2026-12-22T09:30:00Z`. */
function isIso8601(value: string): boolean {
  const m = ISO.exec(value);
  if (!m) return false;
  const [, , month, day, hour, minute, second] = m;
  if (month !== undefined && (Number(month) < 1 || Number(month) > 12)) return false;
  if (day !== undefined) {
    const daysInMonth = new Date(Date.UTC(Number(m[1]), Number(month), 0)).getUTCDate();
    if (Number(day) < 1 || Number(day) > daysInMonth) return false;
  }
  if (hour !== undefined && Number(hour) > 23) return false;
  if (minute !== undefined && Number(minute) > 59) return false;
  if (second !== undefined && Number(second) > 59) return false;
  return true;
}

const describe = (value: unknown): string =>
  value === null ? "null" : value === undefined ? "nothing" : Array.isArray(value) ? "a list" : `a ${typeof value}`;

/** Why a value is not of its column's type, or `undefined` where it is. */
function typeProblem(column: Column, value: unknown): string | undefined {
  switch (column.type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? undefined : `a finite number, got ${describe(value)}${typeof value === "number" ? ` (${value})` : ""}`;
    case "category":
      return typeof value === "string" ? undefined : `a string, got ${describe(value)}`;
    case "boolean":
      return typeof value === "boolean" ? undefined : `a boolean, got ${describe(value)}`;
    case "time":
      return typeof value === "string" && isIso8601(value) ? undefined : `an ISO 8601 string, got ${typeof value === "string" ? JSON.stringify(value.slice(0, 40)) : describe(value)}`;
  }
}

/** The rows as the declared columns give them, in the order the query returned them; or why they are not. */
function checkRows(columns: readonly Column[], rows: unknown): { rows: Row[] } | { error: string } {
  if (!Array.isArray(rows)) return { error: `The query returned ${describe(rows)}, not a list of rows.` };
  if (rows.length > MAX_ROWS) return { error: `The query returned ${rows.length} rows; at most ${MAX_ROWS.toLocaleString("en-US")} are given.` };
  const declared = new Set(columns.map((c) => c.key));
  const checked: Row[] = [];
  for (const [index, row] of rows.entries()) {
    if (typeof row !== "object" || row === null || Array.isArray(row))
      return { error: `Row ${index + 1} is ${describe(row)}, not an object.` };
    for (const key of Object.keys(row))
      if (!declared.has(key)) return { error: `Row ${index + 1} has the key "${key}", which the query did not declare.` };
    const copy: Row = {};
    for (const column of columns) {
      const value = (row as Row)[column.key];
      const problem = typeProblem(column, value);
      if (problem) return { error: `Row ${index + 1}, column "${column.key}" is a ${column.type}: expected ${problem}.` };
      copy[column.key] = value;
    }
    checked.push(copy);
  }
  return { rows: checked };
}

const columnsOf = (query: { columns: readonly Column[] }): Column[] =>
  query.columns.map((c) => ({ key: c.key, title: c.title, type: c.type, ...(c.unit !== undefined ? { unit: c.unit } : {}) }));

/**
 * Runs each panel's query with the reader's own context and the panel's parameters, checks what comes back against
 * the columns the query declared, and gives each panel with its rows or with its own error. The queries run
 * concurrently; one panel's failure never stops the others. A definition `validateDashboard` refuses runs no query:
 * it throws {@link InvalidDashboard}.
 *
 * The package computes no figure and passes the context on untouched: what a query may reach is the product's.
 */
export async function resolveDashboard<Context>(
  definition: Dashboard,
  catalogue: Catalogue<Query<Context>>,
  context: Context,
): Promise<ResolvedDashboard> {
  const validation = validateDashboard(definition, catalogue);
  if (!validation.ok) throw new InvalidDashboard(validation.faults);

  const panels = await Promise.all(
    definition.panels.map(async (panel): Promise<ResolvedPanel> => {
      const query = catalogue.get(panel.query.name) as Query<Context>;
      const columns = columnsOf(query);
      try {
        const returned = await query.run(context, structuredClone(panel.query.params ?? {}));
        const checked = checkRows(query.columns, returned);
        return "error" in checked ? { panel, columns, error: checked.error } : { panel, columns, rows: checked.rows };
      } catch (error) {
        return { panel, columns, error: error instanceof Error ? error.message : String(error) };
      }
    }),
  );
  return { definition, panels };
}
