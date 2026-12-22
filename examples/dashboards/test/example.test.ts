import { PANEL_KINDS, validateDashboard } from "@themaestro/dashboards";
import { describe, expect, it } from "vitest";
import { catalogue } from "../src/catalogue.js";
import { example } from "../src/dashboard.js";
import { render } from "../src/render.js";
import { saveAndResolve } from "../src/save.js";

describe("the example dashboard", () => {
  it("is valid against the invented catalogue and draws all eight kinds", () => {
    expect(validateDashboard(example, catalogue)).toEqual({ ok: true, faults: [] });
    expect(new Set(example.panels.map((p) => p.kind))).toEqual(new Set(PANEL_KINDS));
  });

  it("is saved through the four tools, read back as saved, and resolved with no panel in error", async () => {
    const { tools, queries, saved, listed, read, resolved } = await saveAndResolve();
    expect(tools.map((t) => t.name)).toEqual(["list_dashboard_queries", "list_dashboards", "read_dashboard", "save_dashboard"]);
    expect((queries as { queries: { name: string }[] }).queries.map((q) => q.name)).toEqual(catalogue.queries.map((q) => q.name));
    expect(saved).toEqual({ id: "acme-year", version: 1, revision: 1 });
    expect(listed).toMatchObject({ dashboards: [{ id: "acme-year", title: example.title, revision: 1, panels: example.panels.length }] });
    expect(read.definition).toEqual(example);
    expect(resolved.panels.map((p) => p.panel.id)).toEqual(example.panels.map((p) => p.id));
    for (const p of resolved.panels) {
      expect("error" in p, p.panel.id).toBe(false);
      if ("rows" in p) expect(p.rows.length, p.panel.id).toBeGreaterThan(0);
    }
  });

  it("is drawn on the server with every panel's table in the page", async () => {
    const { html, json } = await render();
    expect(html.match(/<table/g)).toHaveLength(example.panels.length - 1); // the tile of one figure has none
    expect(html).toContain("Acme&#x27;s year");
    expect(JSON.parse(json).definition.id).toBe("acme-year");
    expect(json).not.toContain("<");
  });

  it("holds invented names alone: the company is acme, and nothing is of a tenant, a product or a person", () => {
    const text = JSON.stringify({ example, queries: catalogue.queries.map((q) => ({ name: q.name, title: q.title, description: q.description, columns: q.columns })) });
    expect(text).toMatch(/acme/i);
    expect(text).not.toMatch(/https?:\/\/|@[\w-]+\.\w/);
  });
});
