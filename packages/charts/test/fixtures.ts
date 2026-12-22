import type { Column, Panel, PanelKind } from "@themaestro/dashboards/definition";
import { FALLBACK_COLORS, type ThemeColors } from "../src/theme.js";
import { DEFAULT_LABELS, type Row } from "../src/types.js";
import type { BuildInput } from "../src/kinds/common.js";

/** Colours a test can tell apart, as a theme would resolve them. */
export const colors: ThemeColors = {
  series: ["#101010", "#202020", "#303030", "#404040", "#505050", "#606060", "#707070", "#808080"],
  text: "#aa0000",
  muted: "#00aa00",
  grid: "#0000aa",
  surface: "#aaaa00",
  positive: "#11ee11",
  negative: "#ee1111",
  reference: "#ee11ee",
  band: "#11eeee",
};

export const columns: Column[] = [
  { key: "period", title: "Period", type: "time" },
  { key: "label", title: "Label", type: "category" },
  { key: "to", title: "To", type: "category" },
  { key: "in", title: "In", type: "number", unit: "EUR" },
  { key: "out", title: "Out", type: "number", unit: "EUR" },
  { key: "total", title: "Total", type: "number", unit: "EUR" },
  { key: "ref", title: "Norm", type: "number", unit: "EUR" },
  { key: "low", title: "Low", type: "number", unit: "EUR" },
  { key: "high", title: "High", type: "number", unit: "EUR" },
  { key: "share", title: "Share", type: "number", unit: "percent" },
  { key: "flag", title: "Subtotal", type: "boolean" },
];

export const rows: Row[] = [
  { period: "2026-01", label: "Rent", to: "Costs", in: 1200.5, out: 800, total: 2000.5, ref: 900, low: 1000, high: 1500, share: 0.125, flag: false },
  { period: "2026-02", label: "Wages", to: "Costs", in: 1300, out: 850, total: 2150, ref: 900, low: 1100, high: 1600, share: 0.2, flag: false },
  { period: "2026-03", label: "Margin", to: "Costs", in: 1250, out: 700, total: 1950, ref: 900, low: 1200, high: 1700, share: 0.3, flag: true },
];

export const panelOf = (kind: PanelKind, encode: Panel["encode"], extra: Partial<Panel> = {}): Panel => ({
  id: "p",
  title: "A panel",
  kind,
  query: { name: "q" },
  encode,
  layout: { x: 0, y: 0, w: 6, h: 4 },
  ...extra,
});

export const inputOf = (panel: Panel, over: Partial<BuildInput> = {}): BuildInput => ({
  panel,
  columns,
  rows,
  locale: "nl-NL",
  colors,
  labels: DEFAULT_LABELS,
  ...over,
});

export { FALLBACK_COLORS };
