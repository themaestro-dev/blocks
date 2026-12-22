import { defineCatalogue, type Dashboard, type Query } from "../src/index.js";

/** The example definition of the package, over a fictional product's ledger. */
export const example: Dashboard = {
  schema: "dashboard/1",
  id: "cash-flow",
  title: "Cash flow",
  description: "Money in and out, and where it goes.",
  panels: [
    {
      id: "in-out",
      title: "In and out per period",
      kind: "line",
      query: { name: "ledger.by_period", params: { last: 13 } },
      encode: { x: "period", y: ["in", "out", "out_rolling_3"] },
      layout: { x: 0, y: 0, w: 8, h: 4 },
    },
  ],
};

export type Context = { tenant: string };

/** One query that gives a column of every type, and several numbers, so every kind has what it draws. */
export const ledger = (run: Query<Context>["run"] = () => []): Query<Context> => ({
  name: "ledger.by_period",
  title: "Ledger by period",
  description: "Money in and out per period, with a rolling mean of what went out.",
  params: {
    type: "object",
    properties: {
      last: { type: "integer", minimum: 1, maximum: 60, description: "How many periods." },
      currency: { enum: ["EUR", "USD"] },
    },
    required: ["last"],
  },
  columns: [
    { key: "period", title: "Period", type: "time" },
    { key: "label", title: "Label", type: "category" },
    { key: "other", title: "Other label", type: "category" },
    { key: "in", title: "In", type: "number", unit: "EUR" },
    { key: "out", title: "Out", type: "number", unit: "EUR" },
    { key: "out_rolling_3", title: "Out, rolling 3", type: "number", unit: "EUR" },
    { key: "total", title: "Total", type: "number", unit: "EUR" },
    { key: "ref", title: "Reference", type: "number", unit: "EUR" },
    { key: "low", title: "Low", type: "number", unit: "EUR" },
    { key: "high", title: "High", type: "number", unit: "EUR" },
    { key: "flag", title: "Subtotal", type: "boolean" },
  ],
  run,
});

/** A second query, which may be drawn only as a bar. */
export const tags = (): Query<Context> => ({
  name: "tags.count",
  title: "Tags",
  description: "How many entries carry each tag.",
  params: { type: "object", properties: {} },
  columns: [
    { key: "tag", title: "Tag", type: "category" },
    { key: "n", title: "Entries", type: "number", unit: "count" },
  ],
  kinds: ["bar"],
  run: () => [],
});

export const catalogue = defineCatalogue([ledger(), tags()]);

/** A definition as a test breaks it: any shape, so a test may put in what the types forbid. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Loose = any;

/** An object without one key. */
export function without<T extends Record<string, unknown>>(value: T, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));
}
