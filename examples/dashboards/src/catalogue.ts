import { defineCatalogue, type Query } from "@themaestro/dashboards";

/**
 * The example's whole world: a company called acme, its figures invented, computed by formula so that every run gives
 * the same page. A product's catalogue reads its own data, for the reader's own scope; this one reads nothing.
 */
export interface Context {
  /** Whose figures: the example has one company. */
  company: "acme";
}

const month = (index: number): string => {
  const year = 2026 + Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
};

/** Revenue, costs and a rolling mean, for the twelve months of 2026. */
const sales = Array.from({ length: 12 }, (_, i) => {
  const revenue = Math.round((100_000 + 4_500 * i + 6_000 * Math.sin(i * 1.3)) / 100) * 100;
  const costs = Math.round((78_000 + 2_800 * i + 3_000 * Math.cos(i * 0.9)) / 100) * 100;
  return { month: month(i), revenue, costs, margin: revenue - costs };
});
const rolling = (values: number[], at: number) => {
  const window = values.slice(Math.max(0, at - 2), at + 1);
  return Math.round(window.reduce((a, b) => a + b, 0) / window.length);
};

const money = (key: string, title: string) => ({ key, title, type: "number" as const, unit: "EUR" });
const last = { type: "object" as const, properties: { last: { type: "integer", minimum: 1, maximum: 12, description: "How many of the latest months." } } };
const lastOf = <T>(rows: T[], params: Record<string, string | number | boolean>): T[] => rows.slice(-Number(params["last"] ?? rows.length));

export const queries: Query<Context>[] = [
  {
    name: "sales.by_month",
    title: "Sales by month",
    description: "Revenue and costs of each month, the margin between them, and the mean of the last three months' revenue.",
    params: last,
    columns: [
      { key: "month", title: "Month", type: "time" },
      money("revenue", "Revenue"),
      money("costs", "Costs"),
      money("margin", "Margin"),
      money("revenue_rolling_3", "Revenue, 3-month mean"),
    ],
    run: (_context, params) =>
      lastOf(
        sales.map((row, i) => ({ ...row, revenue_rolling_3: rolling(sales.map((s) => s.revenue), i) })),
        params,
      ),
  },
  {
    name: "costs.by_category",
    title: "Costs by category",
    description: "What each month's costs went on, and their total.",
    params: last,
    columns: [
      { key: "month", title: "Month", type: "time" },
      money("payroll", "Payroll"),
      money("rent", "Rent"),
      money("software", "Software"),
      money("other", "Other"),
      money("total", "Total"),
    ],
    run: (_context, params) =>
      lastOf(
        sales.map((row, i) => {
          const payroll = Math.round(row.costs * 0.62);
          const rent = 6_000;
          const software = 1_800 + 120 * i;
          const other = row.costs - payroll - rent - software;
          return { month: row.month, payroll, rent, software, other, total: payroll + rent + software + other };
        }),
        params,
      ),
  },
  {
    name: "budget.by_team",
    title: "Spend against budget by team",
    description: "What each team spent this year and what its budget was.",
    params: { type: "object", properties: {} },
    columns: [{ key: "team", title: "Team", type: "category" }, money("spend", "Spend"), money("budget", "Budget")],
    run: () => [
      { team: "Sales", spend: 118_000, budget: 120_000 },
      { team: "Support", spend: 96_500, budget: 90_000 },
      { team: "Engineering", spend: 241_000, budget: 260_000 },
      { team: "Operations", spend: 74_200, budget: 70_000 },
      { team: "Legal", spend: 38_900, budget: 45_000 },
    ],
  },
  {
    name: "cash.bridge",
    title: "Cash bridge",
    description: "How the cash at the start of the year became the cash at its end: each step up or down, and the two balances.",
    params: { type: "object", properties: {} },
    columns: [
      { key: "step", title: "Step", type: "category" },
      money("amount", "Amount"),
      { key: "balance", title: "Balance", type: "boolean" },
    ],
    run: () => [
      { step: "Opening cash", amount: 120_000, balance: true },
      { step: "Sales", amount: 310_000, balance: false },
      { step: "Payroll", amount: -180_000, balance: false },
      { step: "Rent", amount: -36_000, balance: false },
      { step: "Software", amount: -24_000, balance: false },
      { step: "Taxes", amount: -41_000, balance: false },
      { step: "Closing cash", amount: 149_000, balance: true },
    ],
  },
  {
    name: "cash.flows",
    title: "Where cash comes from and goes",
    description: "Each flow of cash from where it starts to where it ends, with its size.",
    params: { type: "object", properties: {} },
    columns: [{ key: "from", title: "From", type: "category" }, { key: "to", title: "To", type: "category" }, money("amount", "Amount")],
    run: () => [
      { from: "Sales", to: "Cash", amount: 310_000 },
      { from: "Cash", to: "Payroll", amount: 180_000 },
      { from: "Cash", to: "Rent", amount: 36_000 },
      { from: "Cash", to: "Software", amount: 24_000 },
      { from: "Cash", to: "Taxes", amount: 41_000 },
      { from: "Cash", to: "Reserve", amount: 29_000 },
    ],
  },
  {
    name: "forecast.revenue",
    title: "Revenue forecast with its range",
    description: "The expected revenue of each month of the next year, and the range it is expected to stay within.",
    params: { type: "object", properties: {} },
    columns: [{ key: "month", title: "Month", type: "time" }, money("expected", "Expected revenue"), money("low", "Low"), money("high", "High")],
    run: () =>
      Array.from({ length: 12 }, (_, i) => {
        const expected = Math.round((152_000 + 3_800 * i) / 100) * 100;
        const spread = Math.round((6_000 + 1_900 * i) / 100) * 100;
        return { month: month(12 + i), expected, low: expected - spread, high: expected + spread };
      }),
  },
  {
    name: "kpi.revenue",
    title: "Revenue, latest month",
    description: "The latest month's revenue, its change on the month before, and the months before it.",
    params: { type: "object", properties: {} },
    columns: [{ key: "month", title: "Month", type: "time" }, money("revenue", "Revenue"), { key: "change", title: "Change", type: "number", unit: "percent" }],
    run: () => sales.map((row, i) => ({ month: row.month, revenue: row.revenue, change: i === 0 ? 0 : (row.revenue - sales[i - 1]!.revenue) / sales[i - 1]!.revenue })),
  },
  {
    name: "kpi.customers",
    title: "Customers, latest month",
    description: "How many customers acme had at the end of the latest month, how many it gained that month, and the months before.",
    params: { type: "object", properties: {} },
    columns: [
      { key: "month", title: "Month", type: "time" },
      { key: "customers", title: "Customers", type: "number", unit: "count" },
      { key: "gained", title: "Gained", type: "number", unit: "count" },
    ],
    run: () => sales.map((row, i) => ({ month: row.month, customers: 410 + 14 * i + (i % 3), gained: 12 - (i % 4) * 3 })),
  },
  {
    name: "kpi.margin",
    title: "Margin, latest month",
    description: "The latest month's margin as a share of revenue, its change on the month before, and the months before it.",
    params: { type: "object", properties: {} },
    columns: [{ key: "month", title: "Month", type: "time" }, { key: "margin", title: "Margin", type: "number", unit: "percent" }, { key: "change", title: "Change", type: "number", unit: "percent" }],
    run: () => {
      const share = sales.map((row) => row.margin / row.revenue);
      return sales.map((row, i) => ({ month: row.month, margin: share[i]!, change: i === 0 ? 0 : share[i]! - share[i - 1]! }));
    },
  },
  {
    name: "kpi.cash",
    title: "Cash, now",
    description: "The cash acme holds now.",
    params: { type: "object", properties: {} },
    columns: [{ key: "month", title: "Month", type: "time" }, money("cash", "Cash")],
    run: () => [{ month: "2026-12", cash: 149_000 }],
  },
];

export const catalogue = defineCatalogue(queries);
