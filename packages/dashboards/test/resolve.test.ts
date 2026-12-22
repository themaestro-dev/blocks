import { describe, expect, it } from "vitest";
import { defineCatalogue, InvalidDashboard, MAX_ROWS, resolveDashboard, type Dashboard, type Query, type Row } from "../src/index.js";
import { example, ledger, tags, type Context, type Loose } from "./fixtures.js";

const context: Context = { tenant: "acme" };

/** Three independent panels: two of the ledger (with different parameters) and one of the tags. */
const three: Dashboard = {
  schema: "dashboard/1",
  id: "three",
  title: "Three panels",
  panels: [
    { id: "one", title: "One", kind: "line", query: { name: "ledger.by_period", params: { last: 3 } }, encode: { x: "period", y: ["in"] }, layout: { x: 0, y: 0, w: 6, h: 2 } },
    { id: "two", title: "Two", kind: "bar", query: { name: "ledger.by_period", params: { last: 6, currency: "USD" } }, encode: { x: "label", y: ["out"] }, layout: { x: 6, y: 0, w: 6, h: 2 } },
    { id: "three", title: "Three", kind: "bar", query: { name: "tags.count" }, encode: { x: "tag", y: ["n"] }, layout: { x: 0, y: 2, w: 12, h: 2 } },
  ],
};

const ledgerRows = (): Row[] => [
  { period: "2026-11", label: "a", other: "b", in: 1, out: 2, out_rolling_3: 2, total: 3, ref: 1, low: 0, high: 4, flag: false },
  { period: "2026-12-01", label: "c", other: "d", in: 5.5, out: 0, out_rolling_3: 1, total: 6, ref: 1, low: 0, high: 4, flag: true },
];

function build(overrides: { ledger?: Query<Context>["run"]; tags?: Query<Context>["run"] } = {}) {
  const t = tags();
  return defineCatalogue<Query<Context>>([
    ledger(overrides.ledger ?? (() => ledgerRows())),
    { ...t, run: overrides.tags ?? (() => [{ tag: "x", n: 2 }]) },
  ]);
}

describe("resolveDashboard", () => {
  it("runs each query once, with the reader's context and the panel's parameters, and no other context", async () => {
    const calls: { context: unknown; params: unknown; name: string }[] = [];
    const record = (name: string, rows: Row[]): Query<Context>["run"] => (c, params) => (calls.push({ context: c, params, name }), rows);
    const catalogue = build({ ledger: record("ledger", ledgerRows()), tags: record("tags", [{ tag: "x", n: 1 }]) });
    await resolveDashboard(three, catalogue, context);
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => c.context === context)).toBe(true);
    expect(calls.map((c) => c.params)).toEqual([{ last: 3 }, { last: 6, currency: "USD" }, {}]);
  });

  it("gives each panel with its rows and its columns, rows in the order the query returned them", async () => {
    const rows = [...ledgerRows()].reverse();
    const resolved = await resolveDashboard(example, build({ ledger: () => rows }), context);
    const [panel] = resolved.panels;
    expect(resolved.definition).toBe(example);
    expect(panel).toMatchObject({ panel: example.panels[0] });
    expect((panel as Loose).rows.map((r: Row) => r["period"])).toEqual(["2026-12-01", "2026-11"]);
    expect((panel as Loose).columns[0]).toEqual({ key: "period", title: "Period", type: "time" });
    expect((panel as Loose).columns[3]).toEqual({ key: "in", title: "In", type: "number", unit: "EUR" });
    expect("error" in panel!).toBe(false);
  });

  it("gives a panel's rows as plain objects of the declared columns, in the columns' order", async () => {
    const resolved = await resolveDashboard(example, build(), context);
    const row = (resolved.panels[0] as Loose).rows[0];
    expect(Object.keys(row)).toEqual((resolved.panels[0] as Loose).columns.map((c: Loose) => c.key));
  });

  it("accepts what the columns' types say: an ISO time, a finite number, a string, a boolean", async () => {
    for (const time of ["2026", "2026-02", "2026-02-28", "2024-02-29", "2026-12-22T09:30", "2026-12-22T09:30:15Z", "2026-12-22T09:30:15.123+01:00"]) {
      const rows = [{ ...ledgerRows()[0]!, period: time }];
      const [panel] = (await resolveDashboard(example, build({ ledger: () => rows }), context)).panels;
      expect("error" in panel!, time).toBe(false);
    }
  });

  describe("a query that returns what its columns do not say", () => {
    const wrong = (change: (row: Row) => void) => {
      const rows = ledgerRows();
      change(rows[1]!);
      return rows;
    };

    it.each([
      ["a number that is a string", (r: Row) => (r["in"] = "5"), /Row 2, column "in"/],
      ["a number that is not finite", (r: Row) => (r["in"] = Number.NaN), /Row 2, column "in"/],
      ["a number that is infinite", (r: Row) => (r["out"] = Infinity), /Row 2, column "out"/],
      ["a number that is null", (r: Row) => (r["in"] = null), /Row 2, column "in".*null/],
      ["a category that is a number", (r: Row) => (r["label"] = 3), /Row 2, column "label"/],
      ["a boolean that is a string", (r: Row) => (r["flag"] = "true"), /Row 2, column "flag"/],
      ["a time that is a Date", (r: Row) => (r["period"] = new Date()), /Row 2, column "period"/],
      ["a time that is not ISO 8601", (r: Row) => (r["period"] = "22/12/2026"), /Row 2, column "period".*ISO 8601/],
      ["a time that is not a day", (r: Row) => (r["period"] = "2026-02-30"), /Row 2, column "period"/],
      ["a time that is a number", (r: Row) => (r["period"] = 1766400000000), /Row 2, column "period"/],
      ["a column left out", (r: Row) => delete r["high"], /Row 2, column "high"/],
      ["a key it did not declare", (r: Row) => (r["secret"] = 1), /Row 2 has the key "secret"/],
    ])("%s: the panel carries an error saying which, no rows, and the other panels are given", async (_name, change, message) => {
      const catalogue = build({ ledger: () => wrong(change) });
      const resolved = await resolveDashboard(three, catalogue, context);
      const [one, two, other] = resolved.panels as Loose[];
      expect(one.error).toMatch(message);
      expect("rows" in one).toBe(false);
      expect(one.columns).toHaveLength(11);
      expect(two.error).toMatch(message);
      expect(other.rows).toEqual([{ tag: "x", n: 2 }]);
      expect("error" in other).toBe(false);
    });

    it("more than 5,000 rows", async () => {
      const rows = Array.from({ length: MAX_ROWS + 1 }, () => ledgerRows()[0]!);
      const resolved = await resolveDashboard(three, build({ ledger: () => rows }), context);
      const [one, , other] = resolved.panels as Loose[];
      expect(one.error).toMatch(/5001 rows; at most 5,000/);
      expect("rows" in one).toBe(false);
      expect(other.rows).toHaveLength(1);
    });

    it("exactly 5,000 rows is given", async () => {
      const rows = Array.from({ length: MAX_ROWS }, () => ledgerRows()[0]!);
      const resolved = await resolveDashboard(example, build({ ledger: () => rows }), context);
      expect((resolved.panels[0] as Loose).rows).toHaveLength(MAX_ROWS);
    });

    it("something that is not a list of objects", async () => {
      const notList = await resolveDashboard(example, build({ ledger: () => ({ rows: [] }) as unknown as Row[] }), context);
      expect((notList.panels[0] as Loose).error).toMatch(/not a list/);
      const notRow = await resolveDashboard(example, build({ ledger: () => [[1]] as unknown as Row[] }), context);
      expect((notRow.panels[0] as Loose).error).toMatch(/Row 1/);
    });
  });

  describe("a query that throws", () => {
    it("carries the error's message, and the other panels are given", async () => {
      const catalogue = build({
        ledger: () => {
          throw new Error("The ledger is closed for the night.");
        },
      });
      const resolved = await resolveDashboard(three, catalogue, context);
      const [one, two, other] = resolved.panels as Loose[];
      expect(one.error).toBe("The ledger is closed for the night.");
      expect(two.error).toBe("The ledger is closed for the night.");
      expect("rows" in one).toBe(false);
      expect(other.rows).toHaveLength(1);
    });

    it("whether it throws at once or rejects later, and whether it throws an Error or not", async () => {
      const catalogue = build({ ledger: async () => Promise.reject(new Error("later")), tags: () => { throw "plain text"; } });
      const resolved = await resolveDashboard(three, catalogue, context);
      expect((resolved.panels as Loose[]).map((p) => p.error)).toEqual(["later", "later", "plain text"]);
    });
  });

  describe("a definition validateDashboard refuses", () => {
    it("runs no query and throws, naming the faults", async () => {
      let ran = 0;
      const catalogue = build({ ledger: () => (ran++, ledgerRows()), tags: () => (ran++, []) });
      const bad = structuredClone(three) as Loose;
      bad.panels[0].formatter = "x";
      bad.panels[1].encode.y = ["nope"];
      const refused = await resolveDashboard(bad, catalogue, context).catch((e) => e);
      expect(refused).toBeInstanceOf(InvalidDashboard);
      expect(refused.message).toContain("/panels/0/formatter");
      expect(refused.message).toContain("/panels/1/encode/y/0");
      expect(refused.faults).toHaveLength(2);
      expect(ran).toBe(0);
    });
  });

  describe("independent panels", () => {
    it("run concurrently, and the result keeps the definition's order", async () => {
      const started: string[] = [];
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const slow = (name: string, rows: Row[]): Query<Context>["run"] => async () => {
        started.push(name);
        await gate;
        return rows;
      };
      const catalogue = build({ ledger: slow("ledger", ledgerRows()), tags: slow("tags", [{ tag: "first", n: 1 }]) });
      const pending = resolveDashboard(three, catalogue, context);
      await new Promise((r) => setTimeout(r, 10));
      // All three have started although none has finished: no panel waited for another.
      expect(started).toEqual(["ledger", "ledger", "tags"]);
      release();
      const resolved = await pending;
      expect(resolved.panels.map((p) => p.panel.id)).toEqual(["one", "two", "three"]);
    });

    it("keep the definition's order whichever finishes first", async () => {
      const catalogue = build({
        ledger: (_c, params) => new Promise((resolve) => setTimeout(() => resolve(ledgerRows()), params["last"] === 3 ? 30 : 1)),
      });
      const resolved = await resolveDashboard(three, catalogue, context);
      expect(resolved.panels.map((p) => p.panel.id)).toEqual(["one", "two", "three"]);
    });
  });

  it("does not let a query change the definition through the parameters it is given", async () => {
    const catalogue = build({
      ledger: (_c, params) => {
        (params as Loose)["last"] = 99;
        return ledgerRows();
      },
    });
    const copy = structuredClone(example);
    await resolveDashboard(copy, catalogue, context);
    expect(copy).toEqual(example);
  });
});
