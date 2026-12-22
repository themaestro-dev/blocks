import { describe, expect, it } from "vitest";
import { Ajv2020 } from "ajv/dist/2020.js";
import { dashboardSchema, KIND_RULES, PANEL_KINDS, validateDashboard, type Dashboard, type PanelKind } from "../src/index.js";
import { catalogue, example, without, type Loose } from "./fixtures.js";

const clone = <T>(value: T): T => structuredClone(value);
const faultsOf = (definition: unknown) => validateDashboard(definition, catalogue).faults;
const paths = (definition: unknown) => faultsOf(definition).map((f) => f.path);

function with1(change: (d: Loose) => void): unknown {
  const d = clone(example) as Loose;
  change(d);
  return d;
}

describe("validateDashboard", () => {
  it("gives no fault for the example of the decision", () => {
    expect(validateDashboard(example, catalogue)).toEqual({ ok: true, faults: [] });
  });

  describe("keys the definition does not name", () => {
    it.each(["data", "rows", "values", "option", "formatter", "style", "html", "onClick"])(
      "refuses %s on the dashboard, a panel, a query, an encoding and a layout, each by its path",
      (key) => {
        const d = with1((d) => {
          d[key] = [1];
          d.panels[0][key] = "<b>";
          d.panels[0].query[key] = 1;
          d.panels[0].encode[key] = "period";
          d.panels[0].layout[key] = 1;
        }) as Dashboard;
        const found = paths(d);
        expect(found).toContain(`/${key}`);
        expect(found).toContain(`/panels/0/${key}`);
        expect(found).toContain(`/panels/0/query/${key}`);
        expect(found).toContain(`/panels/0/encode/${key}`);
        expect(found).toContain(`/panels/0/layout/${key}`);
      },
    );

    it("refuses a parameter the query's schema does not name", () => {
      const f = faultsOf(with1((d) => (d.panels[0].query.params.formatter = "x")));
      expect(f).toEqual([expect.objectContaining({ path: "/panels/0/query/params/formatter" })]);
    });

    it("refuses code and what is not JSON data, wherever it sits", () => {
      expect(paths(with1((d) => (d.panels[0].title = () => "x")))).toEqual(["/panels/0/title"]);
      expect(paths(with1((d) => (d.panels[0].query.params.last = new Date())))).toEqual(["/panels/0/query/params/last"]);
      expect(paths(with1((d) => (d.panels[0].note = undefined)))).toEqual(["/panels/0/note"]);
      expect(paths(with1((d) => (d.panels[0].layout.w = Number.NaN)))).toEqual(["/panels/0/layout/w"]);
      const cyclic = clone(example) as Loose;
      cyclic.panels[0].encode.self = cyclic;
      expect(paths(cyclic)).toEqual(["/panels/0/encode/self"]);
    });

    it("refuses a property on a list that is not an item, wherever the list is", () => {
      const onPanels = with1((d) => (d.panels.data = [1, 2, 3]));
      expect(faultsOf(onPanels)).toEqual([expect.objectContaining({ path: "/panels/data" })]);
      const onEncode = with1((d) => (d.panels[0].encode.y.formatter = "<b>"));
      expect(faultsOf(onEncode)).toEqual([expect.objectContaining({ path: "/panels/0/encode/y/formatter" })]);
      expect(paths(with1((d) => (d.panels[0].encode.y[-1] = "in")))).toEqual(["/panels/0/encode/y/-1"]);
      expect(paths(with1((d) => (d.panels[0].encode.y["01"] = "in")))).toEqual(["/panels/0/encode/y/01"]);
    });

    it("refuses a hole in a list", () => {
      const holey = with1((d) => {
        d.panels[0].encode.y = ["in", "out", "total"];
        delete d.panels[0].encode.y[1];
      });
      expect(faultsOf(holey)).toEqual([expect.objectContaining({ path: "/panels/0/encode/y/1" })]);
      // eslint-disable-next-line no-sparse-arrays
      expect(paths(with1((d) => (d.panels[0].encode.y = ["in", , "out"])))).toEqual(["/panels/0/encode/y/1"]);
      expect(paths(with1((d) => (d.panels[0].encode.y.length = 5)))).toEqual(
        ["/panels/0/encode/y/3", "/panels/0/encode/y/4"],
      );
    });

    it("refuses what is not an object", () => {
      for (const bad of [null, [], "x", 1, undefined]) expect(faultsOf(bad)).toHaveLength(1);
    });
  });

  describe("the catalogue", () => {
    it("refuses a query it does not hold, naming the path and what it holds", () => {
      const [fault] = faultsOf(with1((d) => (d.panels[0].query.name = "ledger.nope")));
      expect(fault?.path).toBe("/panels/0/query/name");
      expect(fault?.message).toContain("ledger.by_period");
    });

    it("refuses parameters its schema refuses", () => {
      expect(paths(with1((d) => (d.panels[0].query.params.last = 0)))).toEqual(["/panels/0/query/params/last"]);
      expect(paths(with1((d) => (d.panels[0].query.params.last = 1.5)))).toEqual(["/panels/0/query/params/last"]);
      expect(paths(with1((d) => (d.panels[0].query.params.last = "13")))).toEqual(["/panels/0/query/params/last"]);
      expect(paths(with1((d) => (d.panels[0].query.params.currency = "GBP")))).toEqual(["/panels/0/query/params/currency"]);
      expect(paths(with1((d) => delete d.panels[0].query.params.last))).toEqual(["/panels/0/query/params/last"]);
      expect(paths(with1((d) => delete d.panels[0].query.params))).toEqual(["/panels/0/query/params/last"]);
      expect(paths(with1((d) => (d.panels[0].query.params = [1])))).toHaveLength(1);
      expect(paths(with1((d) => (d.panels[0].query.params.last = { n: 1 })))).toEqual(["/panels/0/query/params/last"]);
    });

    it("refuses a column the query does not give", () => {
      const [fault] = faultsOf(with1((d) => (d.panels[0].encode.y = ["in", "nope"])));
      expect(fault).toMatchObject({ path: "/panels/0/encode/y/1" });
      expect(fault?.message).toContain("nope");
    });

    it("refuses a column of the wrong type for the kind", () => {
      const [fault] = faultsOf(with1((d) => (d.panels[0].encode.y = ["in", "label"])));
      expect(fault).toMatchObject({ path: "/panels/0/encode/y/1" });
      expect(fault?.message).toContain("category");
      expect(paths(with1((d) => (d.panels[0].encode.x = "in")))).toEqual(["/panels/0/encode/x"]);
    });

    it("refuses a kind the query does not allow", () => {
      const d = with1((d) => {
        d.panels[0].query = { name: "tags.count" };
        d.panels[0].encode = { x: "tag", y: ["n"] };
      });
      expect(paths(d)).toEqual(["/panels/0/kind"]);
      expect(paths(with1((d) => ((d.panels[0].query = { name: "tags.count" }), (d.panels[0].kind = "bar"), (d.panels[0].encode = { x: "tag", y: ["n"] }))))).toEqual([]);
    });

    it("refuses a kind that is not one of the eight", () => {
      expect(paths(with1((d) => (d.panels[0].kind = "pie")))).toContain("/panels/0/kind");
    });
  });

  describe("limits", () => {
    const panel = (i: number, over: object = {}) => ({
      ...clone(example.panels[0]!),
      id: `p${i}`,
      layout: { x: (i % 6) * 2, y: Math.floor(i / 6), w: 2, h: 1 },
      ...over,
    });

    it("refuses a repeated panel id", () => {
      const d = with1((d) => d.panels.push({ ...clone(d.panels[0]), layout: { x: 8, y: 0, w: 4, h: 4 } }));
      expect(faultsOf(d)).toEqual([expect.objectContaining({ path: "/panels/1/id" })]);
    });

    it("refuses a title over 120 characters, and accepts 120", () => {
      expect(paths(with1((d) => (d.title = "x".repeat(121))))).toEqual(["/title"]);
      expect(paths(with1((d) => (d.panels[0].title = "x".repeat(121))))).toEqual(["/panels/0/title"]);
      expect(paths(with1((d) => (d.title = "x".repeat(120))))).toEqual([]);
      expect(paths(with1((d) => (d.title = "é".repeat(120))))).toEqual([]);
      expect(paths(with1((d) => (d.title = "")))).toEqual(["/title"]);
      expect(paths(with1((d) => (d.description = "x".repeat(501))))).toEqual(["/description"]);
      expect(paths(with1((d) => (d.panels[0].note = "x".repeat(281))))).toEqual(["/panels/0/note"]);
    });

    it("refuses a text with a control character", () => {
      for (const bad of ["a\u0000b", "a\nb", "a\tb", "a\u007fb", "a\u2028b"]) {
        expect(paths(with1((d) => (d.title = bad)))).toEqual(["/title"]);
        expect(paths(with1((d) => (d.panels[0].note = bad)))).toEqual(["/panels/0/note"]);
      }
    });

    it("refuses more than 24 panels, and fewer than one", () => {
      const many = with1((d) => (d.panels = Array.from({ length: 25 }, (_, i) => panel(i))));
      expect(paths(many)).toEqual(["/panels"]);
      const ok = with1((d) => (d.panels = Array.from({ length: 24 }, (_, i) => panel(i))));
      expect(paths(ok)).toEqual([]);
      expect(paths(with1((d) => (d.panels = [])))).toEqual(["/panels"]);
    });

    it("refuses a layout outside 12 columns", () => {
      expect(paths(with1((d) => (d.panels[0].layout = { x: 8, y: 0, w: 5, h: 4 })))).toEqual(["/panels/0/layout"]);
      expect(paths(with1((d) => (d.panels[0].layout = { x: 0, y: 0, w: 13, h: 4 })))).toEqual(["/panels/0/layout"]);
      expect(paths(with1((d) => (d.panels[0].layout = { x: -1, y: 0, w: 4, h: 4 })))).toEqual(["/panels/0/layout/x"]);
      expect(paths(with1((d) => (d.panels[0].layout = { x: 0, y: 0, w: 0, h: 4 })))).toEqual(["/panels/0/layout/w"]);
      expect(paths(with1((d) => (d.panels[0].layout = { x: 0, y: 0.5, w: 4, h: 4 })))).toEqual(["/panels/0/layout/y"]);
      expect(paths(with1((d) => (d.panels[0].layout = { x: 8, y: 0, w: 4, h: 4 })))).toEqual([]);
    });

    it("refuses two panels that overlap, and accepts two that touch", () => {
      const overlap = with1((d) => d.panels.push({ ...clone(d.panels[0]), id: "second", layout: { x: 7, y: 3, w: 5, h: 2 } }));
      const [fault] = faultsOf(overlap);
      expect(fault).toMatchObject({ path: "/panels/1/layout" });
      expect(fault?.message).toContain("in-out");
      const touch = with1((d) => d.panels.push({ ...clone(d.panels[0]), id: "second", layout: { x: 8, y: 0, w: 4, h: 4 } }));
      expect(paths(touch)).toEqual([]);
      const below = with1((d) => d.panels.push({ ...clone(d.panels[0]), id: "second", layout: { x: 0, y: 4, w: 12, h: 1 } }));
      expect(paths(below)).toEqual([]);
    });

    it("refuses a definition over 64 KB, and accepts one just under", () => {
      const big = with1((d) => (d.description = "x".repeat(500)));
      expect(paths(big)).toEqual([]);
      const huge = with1((d) => {
        d.panels = Array.from({ length: 24 }, (_, i) => panel(i));
        for (const p of d.panels) p.query.params.currency = "EUR";
        d.extra = "x".repeat(70_000);
      });
      const faults = faultsOf(huge);
      expect(faults.some((f) => f.path === "" && /65536/.test(f.message))).toBe(true);
      const bytes = with1((d) => (d.title = "é".repeat(120)));
      expect(paths(bytes)).toEqual([]);
    });

    it("counts a definition's size in bytes, not characters", () => {
      // 20,000 characters of four bytes each: under 64 KB as characters, over it as bytes.
      const d = with1((d) => (d.extra = "\u{1D11E}".repeat(20_000)));
      const faults = faultsOf(d);
      expect(faults).toHaveLength(1);
      expect(faults[0]!.path).toBe("");
      expect(faults[0]!.message).toContain("80");
    });
  });
});

/** A valid encoding for each kind, over the fixture's columns: written out, not read from the rules. */
const VALID: Record<PanelKind, Record<string, unknown>> = {
  line: { x: "period", y: ["in", "out"] },
  bar: { x: "label", y: ["in"] },
  stacked_bar: { x: "period", y: ["in", "out"], total: "total" },
  bar_reference: { x: "label", y: "in", reference: "ref" },
  band: { x: "period", y: ["in"], low: "low", high: "high" },
  waterfall: { x: "label", y: "in", subtotal: "flag" },
  sankey: { source: "label", target: "other", value: "in" },
  tile: { value: "in", delta: "out", spark_x: "period", spark_y: "in" },
};

/** For each role of each kind: a column that is of a type the role does not take. */
const WRONG: Record<string, string> = {
  x: "flag",
  y: "flag",
  total: "label",
  reference: "label",
  low: "label",
  high: "label",
  subtotal: "in",
  source: "in",
  target: "in",
  value: "label",
  delta: "label",
  spark_x: "flag",
  spark_y: "label",
};

function panelOf(kind: PanelKind, encode: Record<string, unknown>) {
  return with1((d) => {
    d.panels[0].kind = kind;
    d.panels[0].encode = encode;
  });
}

describe("the eight kinds", () => {
  it("are the eight of the decision, and each is covered here", () => {
    expect([...PANEL_KINDS].sort()).toEqual(
      ["bar", "bar_reference", "band", "line", "sankey", "stacked_bar", "tile", "waterfall"].sort(),
    );
    expect(Object.keys(VALID).sort()).toEqual([...PANEL_KINDS].sort());
  });

  describe.each(PANEL_KINDS)("%s", (kind) => {
    const roles = Object.entries(KIND_RULES[kind].roles);

    it("holds a valid panel", () => {
      expect(paths(panelOf(kind, VALID[kind]))).toEqual([]);
    });

    it("draws exactly the roles the table names", () => {
      expect(Object.keys(VALID[kind]).sort()).toEqual(roles.map(([role]) => role).sort());
    });

    for (const [role, rule] of roles) {
      if (rule?.required) {
        it(`refuses a panel without ${role}`, () => {
          const rest = without(VALID[kind], role);
          expect(paths(panelOf(kind, rest))).toEqual([`/panels/0/encode/${role}`]);
        });
      } else {
        it(`accepts a panel without ${role}`, () => {
          const rest = without(VALID[kind], role);
          expect(paths(panelOf(kind, rest))).toEqual([]);
        });
      }
      it(`refuses ${role} as a column of the wrong type`, () => {
        const wrong = WRONG[role]!;
        const encode = { ...VALID[kind], [role]: rule?.many ? [wrong] : wrong };
        const found = paths(panelOf(kind, encode));
        expect(found.length).toBeGreaterThan(0);
        expect(found.every((p) => p.startsWith(`/panels/0/encode/${role}`))).toBe(true);
      });
    }
  });

  it("holds the counts the table gives", () => {
    const y = (kind: PanelKind, n: number, extra: object = {}) =>
      paths(panelOf(kind, { ...VALID[kind], y: ["in", "out", "total", "ref", "low", "high", "out_rolling_3", "in", "out"].slice(0, n), ...extra }));
    expect(y("line", 0)).toEqual(["/panels/0/encode/y"]);
    expect(y("line", 8)).toEqual([]);
    expect(y("line", 9)).toEqual(["/panels/0/encode/y"]);
    expect(y("stacked_bar", 1)).toEqual(["/panels/0/encode/y"]);
    expect(y("stacked_bar", 2)).toEqual([]);
    expect(y("band", 4)).toEqual([]);
    expect(y("band", 5)).toEqual(["/panels/0/encode/y"]);
  });

  it("refuses a role a kind does not draw", () => {
    expect(paths(panelOf("line", { ...VALID.line, total: "total" }))).toEqual(["/panels/0/encode/total"]);
    expect(paths(panelOf("sankey", { ...VALID.sankey, x: "period" }))).toEqual(["/panels/0/encode/x"]);
  });
});

describe("the JSON Schema", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const validate = ajv.compile(dashboardSchema);

  it("accepts the example and a panel of every kind", () => {
    expect(validate(example)).toBe(true);
    for (const kind of PANEL_KINDS) expect(validate(panelOf(kind, VALID[kind])), kind).toBe(true);
  });

  it("refuses an unknown key at every level", () => {
    for (const change of [
      (d: Loose) => (d.data = []),
      (d: Loose) => (d.panels[0].option = {}),
      (d: Loose) => (d.panels[0].query.formatter = "x"),
      (d: Loose) => (d.panels[0].layout.style = "x"),
      (d: Loose) => (d.panels[0].encode.html = "x"),
    ])
      expect(validate(with1(change))).toBe(false);
  });

  it("agrees with validateDashboard on what each kind needs", () => {
    for (const kind of PANEL_KINDS)
      for (const [role, rule] of Object.entries(KIND_RULES[kind].roles)) {
        if (!rule?.required) continue;
        const rest = without(VALID[kind], role);
        expect(validate(panelOf(kind, rest)), `${kind} without ${role}`).toBe(false);
      }
  });

  it("holds the limits", () => {
    expect(validate(with1((d) => (d.title = "x".repeat(121))))).toBe(false);
    expect(validate(with1((d) => (d.title = "a\nb")))).toBe(false);
    expect(validate(with1((d) => (d.panels = [])))).toBe(false);
    expect(validate(with1((d) => (d.panels[0].layout.w = 13)))).toBe(false);
  });
});
