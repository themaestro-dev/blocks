// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartPanel, ChartTheme } from "../src/index.js";
import type { ChartOption } from "../src/types.js";
import { columns, panelOf, rows } from "./fixtures.js";
import { fakeBrowserColors, mount, type Loose, type Palette } from "./dom.js";

const drawn = vi.hoisted(() => ({ charts: [] as { element: HTMLElement; renderer: unknown; options: ChartOption[]; disposed: boolean }[] }));
vi.mock("../src/echarts.js", () => ({
  init: (element: HTMLElement, _theme: unknown, opts: { renderer: string }) => {
    const chart = { element, renderer: opts.renderer, options: [] as ChartOption[], disposed: false };
    drawn.charts.push(chart);
    return { setOption: (o: ChartOption) => chart.options.push(o), resize() {}, dispose: () => (chart.disposed = true) };
  },
}));

const palette: Palette = {
  "--ink": { light: "rgb(10, 10, 10)", dark: "rgb(240, 240, 240)" },
  "--rule": { light: "rgb(200, 200, 200)", dark: "rgb(60, 60, 60)" },
  "--s1": { light: "rgb(1, 100, 200)", dark: "rgb(100, 180, 255)" },
  "--mc-grid": { light: "rgb(7, 7, 7)", dark: "rgb(8, 8, 8)" },
};

let browser: ReturnType<typeof fakeBrowserColors>;
beforeEach(() => {
  drawn.charts.length = 0;
  browser = fakeBrowserColors(palette);
});
afterEach(() => {
  browser.restore();
  document.body.innerHTML = "";
});

const lastOption = () => drawn.charts.at(-1)!.options.at(-1) as Loose;
const ready = () => vi.waitFor(() => expect(drawn.charts.at(-1)?.options.length).toBeGreaterThan(0));

const props = (kind: "line" | "bar" | "stacked_bar", y = ["in", "out"]) => ({
  panel: panelOf(kind, { x: "period", y, ...(kind === "stacked_bar" ? { total: "total" } : {}) }, { title: "In and out" }),
  columns,
  rows,
  locale: "nl-NL",
});

describe("ChartPanel", () => {
  it.each([["line", ["line", "line"]], ["bar", ["bar", "bar"]], ["stacked_bar", ["bar", "bar", "line"]]] as const)(
    "draws a %s panel with ECharts' canvas renderer, a series per column in the order given",
    async (kind, types) => {
      const view = await mount(<ChartPanel {...props(kind, ["out", "in"])} />);
      await ready();
      expect(drawn.charts[0]!.renderer).toBe("canvas");
      const series = lastOption()["series"] as { type: string; name: string }[];
      expect(series.map((s) => s.type)).toEqual(types);
      expect(series.slice(0, 2).map((s) => s.name)).toEqual(["Out", "In"]);
      await view.unmount();
      expect(drawn.charts[0]!.disposed).toBe(true);
    },
  );

  it("is a figure with its title, its chart as an image labelled by the table, a Table button and the table", async () => {
    const view = await mount(<ChartPanel {...props("line")} />);
    const figure = view.container.querySelector("figure.mc-panel")!;
    expect(figure.querySelector("h3")!.textContent).toBe("In and out");
    const chart = figure.querySelector("[role=img]")!;
    expect(chart.getAttribute("aria-label")).toMatch(/table below holds its figures/);
    const table = figure.querySelector("table")!;
    expect([...table.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Period", "In", "Out"]);
    expect(table.querySelectorAll("tbody tr")).toHaveLength(3);
    const wrap = figure.querySelector<HTMLElement>(".mc-table-wrap")!;
    const button = figure.querySelector<HTMLButtonElement>("button.mc-table-button")!;
    expect(button.textContent).toBe("Table");
    expect(wrap.dataset["open"]).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(wrap.id);
    await act(async () => button.click());
    expect(wrap.dataset["open"]).toBe("true");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    await view.unmount();
  });

  it("has its table in the server-rendered HTML, formatted as the chart formats it", () => {
    const html = renderToString(<ChartPanel {...props("bar")} />);
    expect(html).toContain("<table");
    expect(html).toContain("<th scope=\"col\">Period</th>");
    expect(html).toContain(new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(1200.5).replace(/\u00a0/g, "\u00a0"));
    expect(html).toContain("role=\"img\"");
    expect(html).toContain("<button");
  });

  it("shows a title, a category and a series name that hold markup as those characters, creating no element", async () => {
    const hostile = "<img src=x onerror=alert(1)>";
    const view = await mount(
      <ChartPanel
        panel={panelOf("bar", { x: "label", y: ["in"] }, { title: hostile, note: hostile })}
        columns={columns.map((c) => (c.key === "in" ? { ...c, title: hostile } : c))}
        rows={rows.map((r) => ({ ...r, label: hostile }))}
        locale="en-US"
      />,
    );
    await act(async () => view.container.querySelector<HTMLButtonElement>("button")!.click());
    expect(view.container.querySelector("img")).toBeNull();
    expect(view.container.querySelector("h3")!.textContent).toBe(hostile);
    expect(view.container.querySelector("th:nth-child(2)")!.textContent).toBe(hostile);
    expect(view.container.querySelector("tbody td")!.textContent).toBe(hostile);
    await ready();
    const tooltip = lastOption()["tooltip"].formatter([{ seriesIndex: 0, value: { ...rows[0], label: hostile }, color: "#000" }]) as string;
    const holder = document.createElement("div");
    holder.innerHTML = tooltip; // what ECharts does with it
    expect(holder.querySelector("img")).toBeNull();
    expect(holder.textContent).toContain(hostile);
    await view.unmount();
  });

  it("refuses to guess a locale", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(mount(<ChartPanel {...props("line")} locale={undefined as unknown as string} />)).rejects.toThrow(/needs a `locale`/);
    quiet.mockRestore();
  });

  it("says a Sankey's loop cannot be drawn, and shows its table without a click", async () => {
    const loop = [
      { label: "A", to: "B", in: 1 },
      { label: "B", to: "A", in: 1 },
    ];
    const view = await mount(<ChartPanel panel={panelOf("sankey", { source: "label", target: "to", value: "in" })} columns={columns} rows={loop} locale="en-US" />);
    expect(view.container.querySelector(".mc-notice")!.textContent).toMatch(/cannot draw a loop/);
    expect(view.container.querySelector("[role=img]")).toBeNull();
    expect(view.container.querySelector<HTMLElement>(".mc-table-wrap")!.dataset["open"]).toBe("true");
    expect(view.container.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(drawn.charts).toHaveLength(0);
    await view.unmount();
  });

  it("takes the words the product gives for the ones it puts on the page", async () => {
    const view = await mount(<ChartPanel {...props("line")} labels={{ table: "Tabel", chartDescription: (t) => `${t}: cijfers in de tabel` }} />);
    expect(view.container.querySelector("button")!.textContent).toBe("Tabel");
    expect(view.container.querySelector("[role=img]")!.getAttribute("aria-label")).toBe("In and out: cijfers in de tabel");
    await view.unmount();
  });
});

describe("ChartTheme", () => {
  const tokens = { series: ["--s1"], text: "--ink", grid: "--rule" } as const;

  it("gives the chart the light colours, and then the dark ones with no reload, when the root's data-theme changes", async () => {
    const view = await mount(
      <ChartTheme tokens={tokens}>
        <ChartPanel {...props("line")} />
      </ChartTheme>,
    );
    await ready();
    expect(lastOption()["textStyle"].color).toBe("rgb(10, 10, 10)");
    expect(lastOption()["color"][0]).toBe("rgb(1, 100, 200)");
    expect(lastOption()["yAxis"].splitLine.lineStyle.color).toBe("rgb(200, 200, 200)");
    const charts = drawn.charts.length;
    await browser.setAttribute(true);
    expect(drawn.charts).toHaveLength(charts); // the same chart, drawn again
    expect(lastOption()["textStyle"].color).toBe("rgb(240, 240, 240)");
    expect(lastOption()["color"][0]).toBe("rgb(100, 180, 255)");
    expect(lastOption()["yAxis"].splitLine.lineStyle.color).toBe("rgb(60, 60, 60)");
    await browser.setAttribute(false);
    expect(lastOption()["textStyle"].color).toBe("rgb(10, 10, 10)");
    await view.unmount();
  });

  it("follows prefers-color-scheme", async () => {
    const view = await mount(
      <ChartTheme tokens={tokens}>
        <ChartPanel {...props("line")} />
      </ChartTheme>,
    );
    await ready();
    await browser.setDark(true);
    expect(lastOption()["textStyle"].color).toBe("rgb(240, 240, 240)");
    await view.unmount();
  });

  it("takes a role left unnamed from its --mc-* property", async () => {
    const view = await mount(
      <ChartTheme tokens={{ text: "--ink" }}>
        <ChartPanel {...props("line")} />
      </ChartTheme>,
    );
    await ready();
    expect(lastOption()["yAxis"].splitLine.lineStyle.color).toBe("rgb(7, 7, 7)"); // --mc-grid
    await browser.setAttribute(true);
    expect(lastOption()["yAxis"].splitLine.lineStyle.color).toBe("rgb(8, 8, 8)");
    await view.unmount();
  });

  it("reads each token through a probe that it removes again", async () => {
    const view = await mount(
      <ChartTheme tokens={tokens}>
        <ChartPanel {...props("line")} />
      </ChartTheme>,
    );
    expect(view.container.querySelectorAll("span[hidden]")).toHaveLength(0);
    await view.unmount();
  });

  it("sets each --mc-* property it is given a token for to that token, so the panel's HTML takes the product's colours", async () => {
    const view = await mount(
      <ChartTheme tokens={{ ...tokens, series: ["--s1", "var(--s2, red)"], surface: "--card" }}>
        <ChartPanel {...props("line")} />
      </ChartTheme>,
    );
    const theme = view.container.querySelector<HTMLElement>(".mc-theme")!;
    const set = (name: string) => theme.style.getPropertyValue(name);
    expect(set("--mc-text")).toBe("var(--ink)");
    expect(set("--mc-grid")).toBe("var(--rule)");
    expect(set("--mc-surface")).toBe("var(--card)");
    expect(set("--mc-series-1")).toBe("var(--s1)");
    expect(set("--mc-series-2")).toBe("var(--s2, red)");
    expect(set("--mc-muted")).toBe(""); // unnamed: the package's own default stays
    expect(set("--mc-series-3")).toBe("");
    // The card, its title, its border and its button read those properties, and nothing else.
    const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");
    expect(css).toMatch(/\.mc-panel\s*\{[^}]*background:\s*var\(--mc-surface\)[^}]*color:\s*var\(--mc-text\)[^}]*border:\s*1px solid var\(--mc-grid\)/);
    expect(css).toMatch(/\.mc-table-button\s*\{[^}]*color:\s*var\(--mc-muted\)/);
    await view.unmount();
  });

  it("leaves a role whose token is its own --mc-* property alone, which would be a cycle", () => {
    const html = renderToString(
      <ChartTheme tokens={{ text: "--mc-text", grid: "var(--mc-grid)", muted: "--ink" }}>
        <span />
      </ChartTheme>,
    );
    expect(html).toContain("--mc-muted:var(--ink)");
    expect(html).not.toContain("--mc-text:");
    expect(html).not.toContain("--mc-grid:");
  });

  it("works without a <ChartTheme> above, with the --mc-* properties", async () => {
    const view = await mount(<ChartPanel {...props("line")} />);
    await ready();
    expect(lastOption()["yAxis"].splitLine.lineStyle.color).toBe("rgb(7, 7, 7)");
    await view.unmount();
  });
});
