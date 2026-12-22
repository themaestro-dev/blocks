// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Dashboard, Panel } from "@themaestro/dashboards/definition";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartPanel, ChartTheme, Dashboard as DashboardView, type ResolvedDashboard } from "../src/index.js";
import type { ChartOption } from "../src/types.js";
import { columns, panelOf, rows } from "./fixtures.js";
import { fakeBrowserColors, mount, type Loose } from "./dom.js";

const drawn = vi.hoisted(() => ({ charts: [] as { options: ChartOption[] }[] }));
vi.mock("../src/echarts.js", () => ({
  init: () => {
    const chart = { options: [] as ChartOption[] };
    drawn.charts.push(chart);
    return { setOption: (o: ChartOption) => chart.options.push(o), resize() {}, dispose() {} };
  },
}));

let browser: ReturnType<typeof fakeBrowserColors>;
beforeEach(() => {
  drawn.charts.length = 0;
  browser = fakeBrowserColors({
    "--pos": { light: "rgb(0, 128, 0)", dark: "rgb(0, 255, 0)" },
    "--neg": { light: "rgb(128, 0, 0)", dark: "rgb(255, 0, 0)" },
  });
});
afterEach(() => {
  browser.restore();
  document.body.innerHTML = "";
});

const at = (id: string, x: number, y: number, w: number, h: number, p: Partial<Panel> = {}): Panel =>
  panelOf("line", { x: "period", y: ["in"] }, { id, title: `Panel ${id}`, layout: { x, y, w, h }, ...p });

const tile = (id: string, encode: Panel["encode"], layout = { x: 0, y: 0, w: 3, h: 2 }) => panelOf("tile", encode, { id, title: `Tile ${id}`, layout });

const panels: Panel[] = [at("a", 0, 2, 8, 4), at("b", 8, 2, 4, 4, { kind: "bar" }), at("c", 0, 6, 6, 3), at("d", 6, 6, 6, 3), tile("e", { value: "in" })];
const definition: Dashboard = { schema: "dashboard/1", id: "d", title: "<b>Cash</b> flow", description: "Money in and out.", panels };
const resolved: ResolvedDashboard = {
  definition,
  panels: panels.map((panel) => ({ panel, columns, rows })),
};

describe("Dashboard", () => {
  it("puts each panel on a grid of 12 columns at its x and w and its y and h, in the definition's order", async () => {
    const view = await mount(<DashboardView resolved={resolved} locale="en-US" />);
    const cells = [...view.container.querySelectorAll<HTMLElement>(".mc-cell")];
    expect(cells.map((c) => c.dataset["panel"])).toEqual(["a", "b", "c", "d", "e"]);
    expect(cells.map((c) => [c.style.getPropertyValue("--mc-col"), c.style.getPropertyValue("--mc-row")])).toEqual([
      ["1 / span 8", "3 / span 4"],
      ["9 / span 4", "3 / span 4"],
      ["1 / span 6", "7 / span 3"],
      ["7 / span 6", "7 / span 3"],
      ["1 / span 3", "1 / span 2"],
    ]);
    await view.unmount();
  });

  it("is laid out by the stylesheet: 12 columns wide, and one column, in order, once its own width is narrow", () => {
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    expect(css).toMatch(/\.mc-grid\s*\{[^}]*grid-template-columns:\s*repeat\(12, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.mc-cell\s*\{[^}]*grid-column:\s*var\(--mc-col\)[^}]*grid-row:\s*var\(--mc-row\)/);
    expect(css).toMatch(/\.mc-dashboard\s*\{[^}]*container-type:\s*inline-size/);
    const narrow = /@container \(max-width: ([\d.]+)rem\)\s*\{([\s\S]*?)\n\}/.exec(css)!;
    expect(Number(narrow[1]) * 16).toBeGreaterThan(400);
    expect(Number(narrow[1]) * 16).toBeLessThan(1200);
    expect(narrow[2]).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(narrow[2]).toMatch(/\.mc-cell\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*auto/);
  });

  it("shows the title and description as text above the grid, as a heading of the level the product sets", async () => {
    const view = await mount(<DashboardView resolved={resolved} locale="en-US" headingLevel={1} />);
    const h1 = view.container.querySelector("h1")!;
    expect(h1.textContent).toBe("<b>Cash</b> flow");
    expect(h1.querySelector("b")).toBeNull();
    expect(view.container.querySelector(".mc-dashboard-description")!.textContent).toBe("Money in and out.");
    expect(h1.compareDocumentPosition(view.container.querySelector(".mc-grid")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(view.container.querySelectorAll("h2")).toHaveLength(5); // the panels, one level lower
    await view.unmount();
    const standard = await mount(<DashboardView resolved={resolved} locale="en-US" />);
    expect(standard.container.querySelector("h2")!.textContent).toBe("<b>Cash</b> flow");
    await standard.unmount();
  });

  it("shows a panel resolved with an error as its title and the error as text, and draws every other panel", async () => {
    const withError: ResolvedDashboard = {
      definition,
      panels: resolved.panels.map((p, i) => (i === 1 ? { panel: p.panel, columns, error: "The query failed: <script>x</script>" } : p)),
    };
    const view = await mount(<DashboardView resolved={withError} locale="en-US" />);
    const failed = view.container.querySelector<HTMLElement>('[data-panel="b"]')!;
    expect(failed.querySelector("h3")!.textContent).toBe("Panel b");
    expect(failed.querySelector(".mc-error")!.textContent).toBe("The query failed: <script>x</script>");
    expect(failed.querySelector("script")).toBeNull();
    expect(failed.querySelector("[role=img]")).toBeNull();
    expect(view.container.querySelectorAll("[role=img]")).toHaveLength(3); // a, c, d; the tile has no sparkline
    await vi.waitFor(() => expect(drawn.charts).toHaveLength(3));
    await view.unmount();
  });

  it("wraps itself in one theme, and renders every panel's table on the server", () => {
    const html = renderToString(<DashboardView resolved={resolved} locale="nl-NL" />);
    expect(html.match(/class="mc-theme"/g)).toHaveLength(1);
    expect(html.match(/<table/g)).toHaveLength(4);
  });

  it("gives each panel a footer the product chooses", async () => {
    const view = await mount(<DashboardView resolved={resolved} locale="en-US" footer={(r) => <code className="def">{r.panel.id}</code>} />);
    expect([...view.container.querySelectorAll(".def")].map((e) => e.textContent)).toEqual(["a", "b", "c", "d", "e"]);
    await view.unmount();
  });
});

describe("tile", () => {
  const tileColumns = [
    ...columns,
    { key: "chg", title: "Change", type: "number" as const, unit: "percent" },
    { key: "day", title: "Day", type: "time" as const },
  ];
  const series = [
    { day: "2026-01-01", in: 100, chg: 0.05 },
    { day: "2026-01-02", in: 120.5, chg: 0.1 },
    { day: "2026-01-03", in: 1234.5, chg: -0.025 },
  ];
  const wrap = (view: React.ReactElement) => <ChartTheme tokens={{ positive: "--pos", negative: "--neg" }}>{view}</ChartTheme>;

  it("shows the last row's figure by its unit and locale, the change with its sign in the negative colour, and a sparkline with no axes", async () => {
    const panel = tile("t", { value: "in", delta: "chg", spark_x: "day", spark_y: "in" });
    const view = await mount(wrap(<ChartPanel panel={panel} columns={tileColumns} rows={series} locale="nl-NL" />));
    expect(view.container.querySelector(".mc-tile-value")!.textContent).toBe(new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(1234.5));
    const delta = view.container.querySelector<HTMLElement>(".mc-tile-delta")!;
    expect(delta.textContent).toBe(new Intl.NumberFormat("nl-NL", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(-0.025));
    expect(delta.textContent).toMatch(/^-|^\u2212/);
    expect(delta.style.color).toBe("var(--neg)");
    expect(delta.dataset["sign"]).toBe("negative");
    await vi.waitFor(() => expect(drawn.charts[0]?.options).toHaveLength(1));
    const option = drawn.charts[0]!.options[0] as Loose;
    expect(option["xAxis"].show).toBe(false);
    expect(option["yAxis"].show).toBe(false);
    expect(option["series"][0]).toMatchObject({ type: "line", data: [100, 120.5, 1234.5], showSymbol: false });
    expect(option["xAxis"].data).toEqual(["2026-01-01", "2026-01-02", "2026-01-03"]);
    expect([...view.container.querySelectorAll("th")].map((t) => t.textContent)).toEqual(["Day", "In"]);
    expect(view.container.querySelectorAll("tbody tr")).toHaveLength(3);
    await view.unmount();
  });

  it("writes a rise with a plus sign in the positive colour", async () => {
    const panel = tile("t", { value: "in", delta: "chg" });
    const view = await mount(wrap(<ChartPanel panel={panel} columns={tileColumns} rows={series.slice(0, 2)} locale="en-US" />));
    const delta = view.container.querySelector<HTMLElement>(".mc-tile-delta")!;
    expect(delta.textContent).toBe("+10%");
    expect(delta.style.color).toBe("var(--pos)");
    await view.unmount();
  });

  it("shows a missing change as nothing, never as 0% in a colour, and a gap in the sparkline, never a 0", async () => {
    const panel = tile("t", { value: "in", delta: "chg", spark_x: "day", spark_y: "in" });
    const data = [
      { day: "2026-01-01", in: 100, chg: 0.05 },
      { day: "2026-01-02", in: null, chg: null },
    ];
    const view = await mount(wrap(<ChartPanel panel={panel} columns={tileColumns} rows={data} locale="en-US" />));
    expect(view.container.querySelector(".mc-tile-delta")).toBeNull();
    expect(view.container.querySelector(".mc-tile-value")!.textContent).toBe("\u2013");
    expect(view.container.textContent).not.toMatch(/NaN|0%/);
    await vi.waitFor(() => expect(drawn.charts[0]?.options).toHaveLength(1));
    expect(((drawn.charts[0]!.options[0] as Loose)["series"][0] as { data: unknown[] }).data).toEqual([100, null]);
    await view.unmount();
  });

  it("shows the figure alone where there is no delta and no sparkline", async () => {
    const view = await mount(<ChartPanel panel={tile("t", { value: "in" })} columns={tileColumns} rows={series} locale="en-US" />);
    expect(view.container.querySelector(".mc-tile-value")!.textContent).toBe(new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" }).format(1234.5));
    expect(view.container.querySelector(".mc-tile-delta")).toBeNull();
    expect(view.container.querySelector("[role=img]")).toBeNull();
    expect(view.container.querySelector("table")).toBeNull();
    expect(view.container.querySelector("button")).toBeNull();
    await view.unmount();
  });
});
