import { createConnector, hostHeaderArrivedHost, type ConnectorTool } from "@themaestro/mcp-connector";
import { describe, expect, it } from "vitest";
import {
  dashboardTools,
  defineCatalogue,
  memoryStore,
  NotFound,
  StaleRevision,
  type Dashboard,
  type DashboardStore,
  type DashboardTool,
  type Query,
  type ToolCall,
} from "../src/index.js";
import { example, ledger, tags, without, type Context, type Loose } from "./fixtures.js";

const ann = { id: "prn-ann", displayName: "Ann Acme" };
const bo = { id: "prn-bo", displayName: "Bo Acme" };
const ctxAnn: Context = { tenant: "acme-north" };
const ctxBo: Context = { tenant: "acme-south" };

/** Everything a query's `run` is asked: nothing may be, from a tool. */
const asked: unknown[] = [];
const queries: Query<Context>[] = [ledger((c, p) => (asked.push([c, p]), [{ period: "2026-01", in: 1 }])), { ...tags(), run: (c, p) => (asked.push([c, p]), [{ tag: "x", n: 1 }]) }];
const catalogue = defineCatalogue(queries);

function setup(store: DashboardStore<Context> = memoryStore<Context>({ scope: (c) => c.tenant, now: () => new Date("2026-12-22T10:00:00.000Z") })) {
  const tools = dashboardTools({ catalogue, store });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t])) as Record<string, DashboardTool<Context>>;
  const call = (name: string, args: unknown, as = ann, context = ctxAnn, extra: Partial<ToolCall<Context>> = {}) =>
    byName[name]!.run({ name, person: as, context, channel: "mcp-connector", client: "acme-claude-ai", arguments: args, ...extra });
  return { tools, store, call };
}

const dashboard = (title = "Cash flow"): Dashboard => ({ ...structuredClone(example), title });

describe("dashboardTools", () => {
  it("gives exactly the four tools, each with a title, a description, an input schema and its hint", () => {
    const { tools } = setup();
    expect(tools.map((t) => t.name)).toEqual(["list_dashboard_queries", "list_dashboards", "read_dashboard", "save_dashboard"]);
    for (const tool of tools) {
      expect(tool.title.length).toBeGreaterThan(5);
      expect(tool.description.length).toBeGreaterThan(80);
      expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
    }
    const hints = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    expect(hints).toEqual({
      list_dashboard_queries: { readOnlyHint: true },
      list_dashboards: { readOnlyHint: true },
      read_dashboard: { readOnlyHint: true },
      save_dashboard: { destructiveHint: false },
    });
  });

  it("is accepted by the connector, whose creation checks every tool", () => {
    const { tools } = setup();
    // The assignment is the type check: the tools are the connector's own shape.
    const connectorTools: ConnectorTool<Context>[] = tools;
    const make = (list: ConnectorTool<Context>[]) =>
      createConnector<Context>({
        addresses: [{ url: "https://app.example.test/connector", clients: ["acme-claude-ai"] }],
        tools: list,
        admit: () => ctxAnn,
        name: "Acme",
        instructions: "Acme's dashboards.",
        issuer: "https://id.example.test",
        jwks: async () => {
          throw new Error("not used");
        },
        arrivedHost: hostHeaderArrivedHost,
      });
    expect(() => make(connectorTools)).not.toThrow();
    // The same check refuses a tool that says neither.
    const unsaid = { ...tools[0]!, annotations: {} };
    expect(() => make([unsaid])).toThrow(/neither readOnlyHint nor destructiveHint/);
  });

  it("describes the kinds and the columns each draws to the assistant's model", () => {
    const { tools } = setup();
    const save = tools.find((t) => t.name === "save_dashboard")!;
    for (const kind of ["line", "bar", "stacked_bar", "bar_reference", "band", "waterfall", "sankey", "tile"]) expect(save.description).toContain(kind);
    expect(JSON.stringify(save.inputSchema)).toContain("dashboard/1");
    expect(JSON.stringify(save.inputSchema)).not.toContain("$schema");
  });

  describe("list_dashboard_queries", () => {
    it("gives each query's name, title, description, parameters' schema, columns and kinds, and no row and no function", async () => {
      const { call } = setup();
      const result = (await call("list_dashboard_queries", {})) as Loose;
      expect(result.queries).toHaveLength(2);
      for (const q of result.queries) expect(Object.keys(q).sort()).toEqual(["columns", "description", "kinds", "name", "params", "title"]);
      expect(result.queries[0]).toMatchObject({ name: "ledger.by_period", title: "Ledger by period", kinds: expect.arrayContaining(["line", "tile"]) });
      expect(result.queries[0].columns[3]).toEqual({ key: "in", title: "In", type: "number", unit: "EUR" });
      expect(result.queries[0].params.properties.last.type).toBe("integer");
      expect(result.queries[1].kinds).toEqual(["bar"]);
      expect(JSON.parse(JSON.stringify(result))).toEqual(result);
      expect(JSON.stringify(result)).not.toContain('"run"');
    });

    it("gives a column's key, title, type and unit and nothing else, and a function on a column does not stop it", async () => {
      const column = { key: "in", title: "In", type: "number" as const, unit: "EUR", secret: "x", format: () => "y" };
      const plain = { key: "label", title: "Label", type: "category" as const, hint: 1 };
      const query = { ...tags(), columns: [plain, column] } as Query<Context>;
      delete (query as Loose).kinds;
      const world = dashboardTools({ catalogue: defineCatalogue([query]), store: memoryStore<Context>() });
      const list = world.find((t) => t.name === "list_dashboard_queries")!;
      const result = (await list.run({ person: ann, context: ctxAnn, channel: "c", client: "c", arguments: {} })) as Loose;
      expect(result.queries[0].columns).toEqual([
        { key: "label", title: "Label", type: "category" },
        { key: "in", title: "In", type: "number", unit: "EUR" },
      ]);
    });

    it("gives a copy: what the assistant's side does to it changes nothing of the catalogue", async () => {
      const { call } = setup();
      const result = (await call("list_dashboard_queries", {})) as Loose;
      result.queries[0].columns.length = 0;
      expect(catalogue.get("ledger.by_period")!.columns.length).toBeGreaterThan(5);
    });
  });

  describe("save_dashboard", () => {
    it("saves a new dashboard as version 1, with the call's person, channel and client, and gives its id, version and revision", async () => {
      const { call, store } = setup();
      const result = await call("save_dashboard", { definition: dashboard() });
      expect(result).toEqual({ id: "cash-flow", version: 1, revision: 1 });
      const stored = await store.get(ctxAnn, "cash-flow");
      expect(stored).toMatchObject({
        version: 1,
        revision: 1,
        savedAt: "2026-12-22T10:00:00.000Z",
        savedBy: { person: ann, channel: "mcp-connector", client: "acme-claude-ai" },
      });
      expect(stored.definition).toEqual(dashboard());
    });

    it("records the person's id and name only, not the rest of the person the connector gives", async () => {
      const { call, store } = setup();
      const full = { ...ann, subject: "s", named: true, claims: { secret: "x" } };
      await call("save_dashboard", { definition: dashboard() }, full as Loose);
      expect((await store.get(ctxAnn, "cash-flow")).savedBy.person).toEqual(ann);
    });

    it("refuses a stale revision, naming the current one, and stores nothing", async () => {
      const { call, store } = setup();
      await call("save_dashboard", { definition: dashboard("One") });
      await call("save_dashboard", { definition: dashboard("Two"), revision: 1 });
      const refused = await call("save_dashboard", { definition: dashboard("Three"), revision: 1 }).catch((e) => e);
      expect(refused).toBeInstanceOf(StaleRevision);
      expect(refused.message).toContain("revision 2");
      expect(refused.current).toBe(2);
      expect((await store.get(ctxAnn, "cash-flow")).definition.title).toBe("Two");
      await expect(store.get(ctxAnn, "cash-flow", 3)).rejects.toBeInstanceOf(NotFound);
    });

    it("refuses a save with no revision over a dashboard that exists, and a revision for one that does not", async () => {
      const { call } = setup();
      await call("save_dashboard", { definition: dashboard() });
      await expect(call("save_dashboard", { definition: dashboard("Again") })).rejects.toThrow(/already exists, at revision 1/);
      await expect(call("save_dashboard", { definition: { ...dashboard(), id: "other" }, revision: 1 })).rejects.toBeInstanceOf(NotFound);
    });

    it("refuses a definition validateDashboard refuses, with one message listing every fault by its path, and stores nothing", async () => {
      const { call, store } = setup();
      const bad = structuredClone(dashboard()) as Loose;
      bad.panels[0].formatter = "x";
      bad.panels[0].encode.y = ["in", "nope"];
      bad.title = "x".repeat(121);
      const refused = await call("save_dashboard", { definition: bad }).catch((e) => e);
      expect(refused).toBeInstanceOf(Error);
      expect(refused.message).toContain("3 faults");
      for (const path of ["/title", "/panels/0/formatter", "/panels/0/encode/y/1"]) expect(refused.message).toContain(`- ${path}:`);
      expect(await store.list(ctxAnn)).toEqual([]);
    });

    it("refuses a definition with a property on a list or a hole in one, and stores nothing", async () => {
      const { call, store } = setup();
      const onList = structuredClone(dashboard()) as Loose;
      onList.panels[0].encode.y.formatter = "<b>";
      await expect(call("save_dashboard", { definition: onList })).rejects.toThrow(/- \/panels\/0\/encode\/y\/formatter:/);
      const holey = structuredClone(dashboard()) as Loose;
      delete holey.panels[0].encode.y[1];
      await expect(call("save_dashboard", { definition: holey })).rejects.toThrow(/- \/panels\/0\/encode\/y\/1:/);
      const onPanels = structuredClone(dashboard()) as Loose;
      onPanels.panels.data = [1];
      await expect(call("save_dashboard", { definition: onPanels })).rejects.toThrow(/- \/panels\/data:/);
      expect(await store.list(ctxAnn)).toEqual([]);
    });

    it("refuses arguments that are not what it takes", async () => {
      const { call } = setup();
      await expect(call("save_dashboard", {})).rejects.toThrow(/needs "definition"/);
      await expect(call("save_dashboard", { definition: JSON.stringify(dashboard()) })).rejects.toThrow(/needs "definition"/);
      await expect(call("save_dashboard", { definition: dashboard(), revision: 0 })).rejects.toThrow(/"revision"/);
      await expect(call("save_dashboard", { definition: dashboard(), revision: "1" })).rejects.toThrow(/"revision"/);
      await expect(call("save_dashboard", { definition: dashboard(), force: true })).rejects.toThrow(/no argument "force"/);
      await expect(call("save_dashboard", "x")).rejects.toThrow(/object/);
    });

    it("stores a copy: changing the definition afterwards changes nothing stored", async () => {
      const { call, store } = setup();
      const definition = dashboard();
      await call("save_dashboard", { definition });
      definition.title = "Changed";
      expect((await store.get(ctxAnn, "cash-flow")).definition.title).toBe("Cash flow");
    });
  });

  describe("read_dashboard and list_dashboards", () => {
    async function savedThrice() {
      const world = setup();
      await world.call("save_dashboard", { definition: dashboard("One") });
      await world.call("save_dashboard", { definition: dashboard("Two"), revision: 1 }, bo);
      await world.call("save_dashboard", { definition: dashboard("Three"), revision: 2 }, bo);
      return world;
    }

    it("reads version 1 of a dashboard saved three times, with the current revision", async () => {
      const { call } = await savedThrice();
      const old = (await call("read_dashboard", { id: "cash-flow", version: 1 })) as Loose;
      expect(old).toMatchObject({ id: "cash-flow", version: 1, revision: 3 });
      expect(old.definition.title).toBe("One");
      const current = (await call("read_dashboard", { id: "cash-flow" })) as Loose;
      expect(current).toMatchObject({ version: 3, revision: 3 });
      expect(current.definition.title).toBe("Three");
    });

    it("lists the dashboard once, with its title, revision, when and by whom last saved, and its count of panels", async () => {
      const { call } = await savedThrice();
      const { dashboards } = (await call("list_dashboards", {})) as Loose;
      expect(dashboards).toEqual([
        {
          id: "cash-flow",
          title: "Three",
          revision: 3,
          savedAt: "2026-12-22T10:00:00.000Z",
          savedBy: { person: bo, channel: "mcp-connector", client: "acme-claude-ai" },
          panels: 1,
        },
      ]);
    });

    it("says so, in a sentence, for a dashboard or a version that is not there", async () => {
      const { call } = await savedThrice();
      await expect(call("read_dashboard", { id: "nope" })).rejects.toThrow(/no dashboard "nope"/);
      await expect(call("read_dashboard", { id: "cash-flow", version: 4 })).rejects.toThrow(/no version 4/);
      await expect(call("read_dashboard", {})).rejects.toThrow(/needs "id"/);
      await expect(call("read_dashboard", { id: "cash-flow", version: 0 })).rejects.toThrow(/"version"/);
      await expect(call("list_dashboards", { all: true })).rejects.toThrow(/no argument "all"/);
    });

    it("gives a copy of what the store holds", async () => {
      const { call, store } = await savedThrice();
      const read = (await call("read_dashboard", { id: "cash-flow" })) as Loose;
      read.definition.title = "Changed";
      expect((await store.get(ctxAnn, "cash-flow")).definition.title).toBe("Three");
    });
  });

  describe("the context", () => {
    it("is each call's own: the store is asked with it, and one context's dashboards are not another's", async () => {
      const seen: { fn: string; context: Context }[] = [];
      const inner = memoryStore<Context>({ scope: (c) => c.tenant });
      const spy: DashboardStore<Context> = {
        list: (c) => (seen.push({ fn: "list", context: c }), inner.list(c)),
        get: (c, ...rest) => (seen.push({ fn: "get", context: c }), inner.get(c, ...rest)),
        save: (c, ...rest) => (seen.push({ fn: "save", context: c }), inner.save(c, ...rest)),
      };
      const { call } = setup(spy);
      await call("save_dashboard", { definition: dashboard("North's") }, ann, ctxAnn);
      await call("save_dashboard", { definition: { ...dashboard("South's"), id: "south-only" } }, bo, ctxBo);
      await call("read_dashboard", { id: "cash-flow" }, ann, ctxAnn);
      const north = (await call("list_dashboards", {}, ann, ctxAnn)) as Loose;
      const south = (await call("list_dashboards", {}, bo, ctxBo)) as Loose;

      expect(seen.map((s) => [s.fn, s.context])).toEqual([
        ["save", ctxAnn],
        ["save", ctxBo],
        ["get", ctxAnn],
        ["list", ctxAnn],
        ["list", ctxBo],
      ]);
      expect(seen.every((s) => s.context === ctxAnn || s.context === ctxBo)).toBe(true);
      expect(north.dashboards.map((d: Loose) => d.id)).toEqual(["cash-flow"]);
      expect(south.dashboards.map((d: Loose) => d.id)).toEqual(["south-only"]);
      await expect(call("read_dashboard", { id: "south-only" }, ann, ctxAnn)).rejects.toBeInstanceOf(NotFound);
    });
  });

  describe("what no tool does", () => {
    it("runs no query, returns no row, and deletes nothing", async () => {
      const before = asked.length;
      const { tools, call } = setup();
      await call("list_dashboard_queries", {});
      await call("save_dashboard", { definition: dashboard() });
      await call("list_dashboards", {});
      const read = await call("read_dashboard", { id: "cash-flow" });
      expect(asked.length).toBe(before);
      expect(JSON.stringify(read)).not.toMatch(/"rows"/);
      expect(tools.map((t) => t.name).filter((n) => /delete|remove|drop|resolve|run|query$/.test(n))).toEqual([]);
      expect(tools.some((t) => /delete|remove/i.test(t.name + t.title))).toBe(false);
      expect(tools).toHaveLength(4);
    });

    it("keeps no state of its own: two sets of tools over one store see the same dashboards", async () => {
      const store = memoryStore<Context>({ scope: (c) => c.tenant });
      const a = setup(store);
      const b = setup(store);
      await a.call("save_dashboard", { definition: dashboard() });
      expect(((await b.call("list_dashboards", {})) as Loose).dashboards).toHaveLength(1);
    });
  });
});

describe("memoryStore", () => {
  it("keeps every version, and reads each under the current revision", async () => {
    const store = memoryStore<string>({ now: () => new Date("2026-12-22T10:00:00.000Z") });
    const by = { person: ann, channel: "mcp-connector", client: "c" };
    await store.save("x", dashboard("One"), { by });
    await store.save("x", dashboard("Two"), { revision: 1, by });
    expect((await store.get("x", "cash-flow", 1)).revision).toBe(2);
    expect((await store.get("x", "cash-flow", 2)).definition.title).toBe("Two");
    expect(await store.list("y")).toEqual([]);
  });

  it("scopes by the context, which differs for two contexts that are not equal", async () => {
    const store = memoryStore<Context>();
    const by = { person: ann, channel: "mcp-connector", client: "c" };
    await store.save(ctxAnn, dashboard(), { by });
    expect(await store.list(ctxBo)).toEqual([]);
    expect(await store.list({ ...ctxAnn })).toHaveLength(1);
  });

  it("never gives what it holds: a change to what it gave changes nothing", async () => {
    const store = memoryStore<string>();
    const by = { person: ann, channel: "mcp-connector", client: "c" };
    await store.save("x", dashboard(), { by });
    const got = await store.get("x", "cash-flow");
    got.definition.title = "Changed";
    expect((await store.get("x", "cash-flow")).definition.title).toBe("Cash flow");
    expect(without({ a: 1, b: 2 }, "a")).toEqual({ b: 2 });
  });
});
