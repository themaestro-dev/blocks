import { SVGRenderer } from "echarts/renderers";
import { init, use } from "echarts/core";
import { describe, expect, it } from "vitest";
import "../src/echarts.js";
import { buildPanel } from "../src/kinds/index.js";
import { hasLoop } from "../src/kinds/sankey.js";
import { stepsOf } from "../src/kinds/waterfall.js";
import type { ChartOption, Built } from "../src/types.js";
import { colors, columns, inputOf, panelOf, rows } from "./fixtures.js";

// The package draws on a canvas; a test reads what ECharts draws as SVG, which needs no canvas.
use([SVGRenderer]);

type Series = { type: string; name?: string; stack?: string; encode?: Record<string, unknown>; data?: unknown[] };
const seriesOf = (built: Built): Series[] => (built.option as { series: Series[] }).series;

/** What ECharts itself makes of an option: its series as it keeps them, and the SVG it draws. */
function draw(option: ChartOption | null) {
  const chart = init(null, null, { renderer: "svg", ssr: true, width: 640, height: 320 });
  chart.setOption(option as never);
  const svg = chart.renderToSVGString();
  const series = (chart.getOption() as { series: Series[] }).series;
  chart.dispose();
  return { svg, series };
}

describe("line, bar and stacked_bar", () => {
  it("draws a line series per y column, in the order given, over a dataset of the rows", () => {
    const built = buildPanel(inputOf(panelOf("line", { x: "period", y: ["out", "in", "total"] })));
    expect(seriesOf(built).map((s) => [s.type, s.name])).toEqual([["line", "Out"], ["line", "In"], ["line", "Total"]]);
    expect(built.option).toMatchObject({ color: colors.series, dataset: { dimensions: ["period", "out", "in", "total"], source: rows } });
    const { series, svg } = draw(built.option);
    expect(series.map((s) => s.name)).toEqual(["Out", "In", "Total"]);
    expect(svg).toContain("<svg");
  });

  it("draws bars in groups, one series per y column", () => {
    const built = buildPanel(inputOf(panelOf("bar", { x: "label", y: ["in", "out"] })));
    expect(seriesOf(built).map((s) => [s.type, s.name, s.stack])).toEqual([["bar", "In", undefined], ["bar", "Out", undefined]]);
    expect(draw(built.option).series.map((s) => s.type)).toEqual(["bar", "bar"]);
  });

  it("stacks the bars and draws the total as a line over the stacks", () => {
    const built = buildPanel(inputOf(panelOf("stacked_bar", { x: "period", y: ["in", "out"], total: "total" })));
    expect(seriesOf(built).map((s) => [s.type, s.name, s.stack])).toEqual([["bar", "In", "stack"], ["bar", "Out", "stack"], ["line", "Total", undefined]]);
    expect(built.table.headers).toEqual(["Period", "In", "Out", "Total"]);
    expect(draw(built.option).series).toHaveLength(3);
  });

  it("draws a stacked bar without a total as stacks alone", () => {
    const built = buildPanel(inputOf(panelOf("stacked_bar", { x: "period", y: ["in", "out"] })));
    expect(seriesOf(built).map((s) => s.type)).toEqual(["bar", "bar"]);
  });

  it("formats axis labels, tooltips and the table by the columns' units and the locale", () => {
    const built = buildPanel(inputOf(panelOf("bar", { x: "period", y: ["in"] })));
    const euro = (n: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(n);
    const option = built.option as { yAxis: { axisLabel: { formatter(v: number): string } }; xAxis: { axisLabel: { formatter(v: string): string } }; tooltip: { formatter(p: unknown): string } };
    expect(option.yAxis.axisLabel.formatter(1500)).toBe(euro(1500));
    expect(option.xAxis.axisLabel.formatter("2026-01")).toBe(new Intl.DateTimeFormat("nl-NL", { year: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1))));
    const tip = option.tooltip.formatter([{ seriesIndex: 0, color: "#123456", value: rows[0] }]);
    expect(tip).toContain(euro(1200.5));
    expect(built.table.rows[0]).toEqual([new Intl.DateTimeFormat("nl-NL", { year: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1))), euro(1200.5)]);
  });

  it("gives the table the columns' titles as its headers", () => {
    const built = buildPanel(inputOf(panelOf("line", { x: "period", y: ["in", "out"] })));
    expect(built.table.headers).toEqual(["Period", "In", "Out"]);
    expect(built.table.rows).toHaveLength(rows.length);
  });

  it("shows a hostile title, category and series name as text in the tooltip, the axis and the table", () => {
    const hostile = "<img src=x onerror=alert(1)>";
    const cols = columns.map((c) => (c.key === "in" ? { ...c, title: hostile } : c));
    const data = rows.map((r) => ({ ...r, label: hostile }));
    const built = buildPanel(inputOf(panelOf("bar", { x: "label", y: ["in"] }, { title: hostile }), { columns: cols, rows: data }));
    const option = built.option as { xAxis: { axisLabel: { formatter(v: string): string } }; tooltip: { formatter(p: unknown): string } };
    const tip = option.tooltip.formatter([{ seriesIndex: 0, color: hostile, value: data[0] }]);
    expect(tip).not.toContain("<img");
    expect(tip).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(option.xAxis.axisLabel.formatter(hostile)).toBe(hostile); // canvas text, never markup
    expect(built.table.headers).toEqual(["Label", hostile]);
    expect(built.table.rows[0]![0]).toBe(hostile);
  });
});

describe("waterfall", () => {
  const wf = (over = {}) => inputOf(panelOf("waterfall", { x: "label", y: "in", subtotal: "flag" }), over);
  const steps = [
    { label: "Start", in: 100, flag: false },
    { label: "Up", in: 50, flag: false },
    { label: "Down", in: -30, flag: false },
    { label: "Sub", in: 120, flag: true },
    { label: "After", in: -20, flag: false },
  ];

  it("starts each step where the last ended, and draws a subtotal from zero", () => {
    expect(stepsOf(steps, "label", "in", "flag").map((s) => [s.start, s.end])).toEqual([[0, 100], [100, 150], [150, 120], [0, 120], [120, 100]]);
  });

  it("rises in the positive colour, falls in the negative, and draws the subtotal in the first series colour", () => {
    const built = buildPanel(wf({ rows: steps }));
    const [series] = seriesOf(built);
    expect(series!.type).toBe("custom");
    const colorsOfSteps = (series!.data as { itemStyle: { color: string } }[]).map((d) => d.itemStyle.color);
    expect(colorsOfSteps).toEqual([colors.positive, colors.positive, colors.negative, colors.series[0], colors.negative]);
    expect((series!.data as { value: number[] }[]).map((d) => d.value)).toEqual([[0, 0, 100], [1, 100, 150], [2, 150, 120], [3, 0, 120], [4, 120, 100]]);
  });

  it("is drawn by ECharts with the colours of the steps", () => {
    const { svg } = draw(buildPanel(wf({ rows: steps })).option);
    for (const colour of [colors.positive, colors.negative, colors.series[0]!]) expect(svg).toContain(colour);
  });

  it("lists each step and the running figure in the table", () => {
    const built = buildPanel(wf({ rows: steps }));
    const euro = (n: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(n);
    expect(built.table.headers).toEqual(["Label", "In", "Running figure"]);
    expect(built.table.rows.map((r) => r[2])).toEqual([100, 150, 120, 120, 100].map(euro));
    expect(built.table.rows.map((r) => r[0])).toEqual(["Start", "Up", "Down", "Sub", "After"]);
  });
});

describe("figures that are missing", () => {
  const wf = (data: Record<string, unknown>[]) => inputOf(panelOf("waterfall", { x: "label", y: "in", subtotal: "flag" }), { rows: data });
  const text = (built: Built) => JSON.stringify(built.table) + JSON.stringify(built.option, (_k, v) => (typeof v === "function" ? undefined : v));

  it("leaves a waterfall's missing step blank, and the running figure unknown after it until a subtotal gives one", () => {
    const data = [
      { label: "Start", in: 100, flag: true },
      { label: "Lost", in: null, flag: false },
      { label: "After", in: -20, flag: false },
      { label: "Sub", in: 90, flag: true },
      { label: "Next", in: 10, flag: false },
    ];
    expect(stepsOf(data, "label", "in", "flag").map((s) => [s.start, s.end])).toEqual([[0, 100], [undefined, undefined], [undefined, undefined], [0, 90], [90, 100]]);
    const built = buildPanel(wf(data));
    const euro = (n: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(n);
    expect(built.table.rows.map((r) => r.slice(1))).toEqual([[euro(100), euro(100)], ["", ""], [euro(-20), ""], [euro(90), euro(90)], [euro(10), euro(100)]]);
    expect(text(built)).not.toMatch(/NaN/);
    expect(built.notice).toMatch(/missing/);
    const values = (seriesOf(built)[0]!.data as { value: unknown[] }[]).map((d) => d.value);
    expect(values[1]).toEqual([1, null, null]);
    expect(values[2]).toEqual([2, null, null]);
    // ECharts draws what it can and does not fail on the rest.
    expect(draw(built.option).svg).toContain("<svg");
  });

  it("treats NaN and a missing key as missing too, and says nothing where nothing is missing", () => {
    const built = buildPanel(wf([{ label: "A", in: Number.NaN, flag: false }, { label: "B", flag: false }]));
    expect(built.table.rows).toEqual([["A", "", ""], ["B", "", ""]]);
    expect(buildPanel(wf([{ label: "A", in: 5, flag: false }])).notice).toBeUndefined();
  });

  it("leaves out a Sankey flow with no figure, says so, and keeps it blank in the table", () => {
    const built = buildPanel(inputOf(panelOf("sankey", { source: "label", target: "to", value: "in" }), { rows: [{ label: "A", to: "B", in: 5 }, { label: "B", to: "C", in: null }] }));
    expect((seriesOf(built)[0] as unknown as { links: unknown[] }).links).toHaveLength(1);
    expect(built.notice).toMatch(/missing/);
    expect(built.table.rows[1]![2]).toBe("");
  });

  it("leaves out a band that has a hole in its edges, draws the lines, and says so", () => {
    const data = rows.map((r, i) => (i === 1 ? { ...r, high: null } : r));
    const built = buildPanel(inputOf(panelOf("band", { x: "period", y: ["in"], low: "low", high: "high" }), { rows: data }));
    expect(seriesOf(built).map((s) => s.type)).toEqual(["line"]);
    expect(built.notice).toMatch(/missing/);
    expect(text(built)).not.toMatch(/NaN/);
  });
});

describe("sankey", () => {
  const flows = (pairs: [string, string, number][]) => pairs.map(([label, to, n]) => ({ label, to, in: n }));
  const sk = (pairs: [string, string, number][]) => inputOf(panelOf("sankey", { source: "label", target: "to", value: "in" }), { rows: flows(pairs) });

  it("draws nodes and flows in the series colours, and lists each flow from, to and its value", () => {
    const built = buildPanel(sk([["Sales", "Cash", 10], ["Cash", "Costs", 6], ["Cash", "Savings", 4]]));
    const [series] = seriesOf(built) as unknown as { type: string; data: { name: string }[]; links: unknown[] }[];
    expect(series!.type).toBe("sankey");
    expect(series!.data.map((n) => n.name)).toEqual(["Sales", "Cash", "Costs", "Savings"]);
    expect(series!.links).toHaveLength(3);
    expect(built.option).toMatchObject({ color: colors.series });
    expect(built.table.headers).toEqual(["Label", "To", "In"]);
    expect(built.table.rows[1]).toEqual(["Cash", "Costs", new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(6)]);
    const { svg } = draw(built.option);
    expect(svg).toContain("<path");
    expect(svg).toContain('fill="rgb(16,16,16)"'); // a series colour, as ECharts writes it
  });

  it("says it cannot draw a loop, draws nothing, and still gives its table", () => {
    const built = buildPanel(sk([["A", "B", 1], ["B", "C", 1], ["C", "A", 1]]));
    expect(built.option).toBeNull();
    expect(built.notice).toMatch(/cannot draw a loop/);
    expect(built.table.rows).toHaveLength(3);
  });

  it("finds a loop, a flow from a place to itself, and no loop where flows only meet", () => {
    expect(hasLoop([{ source: "A", target: "A" }])).toBe(true);
    expect(hasLoop([{ source: "A", target: "B" }, { source: "A", target: "C" }, { source: "B", target: "D" }, { source: "C", target: "D" }])).toBe(false);
  });
});

describe("bar_reference", () => {
  it("draws each bar with a marker at its reference in the reference colour, and names both in the legend", () => {
    const built = buildPanel(inputOf(panelOf("bar_reference", { x: "label", y: "in", reference: "ref" })));
    const [bar, marker] = seriesOf(built) as unknown as { type: string; name: string; itemStyle?: { color: string }; symbol?: string }[];
    expect(bar).toMatchObject({ type: "bar", name: "In" });
    expect(marker).toMatchObject({ type: "line", name: "Norm", symbol: "rect", itemStyle: { color: colors.reference } });
    expect((built.option as { legend: { data: { name: string }[] } }).legend.data.map((d) => d.name)).toEqual(["In", "Norm"]);
    expect(built.table.headers).toEqual(["Label", "In", "Norm"]);
    expect(draw(built.option).svg).toContain(colors.reference);
  });
});

describe("band", () => {
  it("shades the area between low and high in the band colour, under the lines of y", () => {
    const built = buildPanel(inputOf(panelOf("band", { x: "period", y: ["total", "in"], low: "low", high: "high" })));
    const list = seriesOf(built) as unknown as { type: string; name: string; z: number }[];
    expect(list.map((s) => [s.type, s.name])).toEqual([["line", "Total"], ["line", "In"], ["custom", "Range"]]);
    expect(Math.max(...list.slice(0, 2).map((s) => s.z))).toBeGreaterThan(list[2]!.z);
    expect(built.table.headers).toEqual(["Period", "Total", "In", "Low", "High"]);
    expect(draw(built.option).svg).toContain(colors.band);
  });

  it("draws the band's polygon from the rows' lows and highs", () => {
    const built = buildPanel(inputOf(panelOf("band", { x: "period", y: ["total"], low: "low", high: "high" })));
    const custom = (built.option as { series: { renderItem?: (p: unknown, api: unknown) => { shape: { points: number[][] } } }[] }).series[1]!;
    const api = { coord: ([i, v]: [number, number]) => [i * 10, 1000 - v] };
    expect(custom.renderItem!({}, api).shape.points).toEqual([[0, -500], [10, -600], [20, -700], [20, -200], [10, -100], [0, 0]]);
  });
});

describe("colours", () => {
  const kinds = [
    panelOf("line", { x: "period", y: ["in"] }),
    panelOf("bar", { x: "period", y: ["in"] }),
    panelOf("waterfall", { x: "label", y: "in", subtotal: "flag" }),
    panelOf("sankey", { source: "label", target: "to", value: "in" }),
    panelOf("bar_reference", { x: "label", y: "in", reference: "ref" }),
    panelOf("band", { x: "period", y: ["in"], low: "low", high: "high" }),
  ];
  const dark = { ...colors, series: colors.series.map((c) => c.replace("#", "#f")), text: "#fafafa", positive: "#22ff22", negative: "#ff2222", reference: "#ffffee", band: "#ee22ee" };

  it.each(kinds.map((p) => [p.kind, p] as const))("%s takes the theme's resolved colours, and the others when the theme changes", (_kind, panel) => {
    const flows = panel.kind === "sankey" ? { rows: [{ label: "A", to: "B", in: 1 }] } : {};
    const light = JSON.stringify(buildPanel(inputOf(panel, flows)).option, (_k, v) => (typeof v === "function" ? undefined : v));
    const darker = JSON.stringify(buildPanel(inputOf(panel, { ...flows, colors: dark })).option, (_k, v) => (typeof v === "function" ? undefined : v));
    expect(light).toContain(colors.text);
    expect(light).not.toContain(dark.text);
    expect(darker).toContain(dark.text);
    expect(darker).not.toContain(`"${colors.text}"`);
    expect(darker).toContain(dark.series[0]);
  });
});
