import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PANEL_KINDS, validateDashboard } from "@themaestro/dashboards";
import { describe, expect, it } from "vitest";
import { tokens } from "../src/app.js";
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

describe("the example's palette", () => {
  const read = (...parts: string[]) => readFileSync(join(import.meta.dirname, ...parts), "utf8");
  const value = (css: string, property: string) => new RegExp(`${property}:\\s*([^;]+);`).exec(css)?.[1]?.trim();

  it("differs, in light and in dark, from the package's own defaults for every role, so a panel in the package's colours would be seen", () => {
    const page = read("..", "page.css");
    const defaults = read("..", "..", "..", "packages", "charts", "styles.css");
    const named: [string, string][] = [
      ...tokens.series.map((token, i): [string, string] => [token, `--mc-series-${i + 1}`]),
      ...(["text", "muted", "grid", "surface", "positive", "negative", "reference", "band"] as const).map((role): [string, string] => [tokens[role], `--mc-${role}`]),
    ];
    expect(named.length).toBeGreaterThan(8);
    for (const [token, fallback] of named) {
      const own = value(page, token);
      const theirs = value(defaults, fallback);
      expect(own, token).toBeDefined();
      expect(theirs, fallback).toBeDefined();
      const [ownLight, ownDark] = /light-dark\(([^,]+),\s*([^)]+)\)/.exec(own!)!.slice(1);
      const [theirLight, theirDark] = /light-dark\(([^,]+),\s*([^)]+)\)/.exec(theirs!)!.slice(1);
      // `reference` and `band` repeat the ink and the first series colour; each is still the product's own value.
      expect(ownLight, `${token} light`).not.toBe(theirLight);
      expect(ownDark, `${token} dark`).not.toBe(theirDark);
    }
  });
});
