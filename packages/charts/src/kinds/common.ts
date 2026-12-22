import type { Column, Panel } from "@themaestro/dashboards/definition";
import { escapeHtml } from "../escape.js";
import { formatCell, formatNumber } from "../format.js";
import type { ThemeColors } from "../theme.js";
import type { Labels, Row, TableData } from "../types.js";

/** What a kind is given. */
export interface BuildInput {
  panel: Panel;
  columns: readonly Column[];
  rows: readonly Row[];
  locale: string;
  colors: ThemeColors;
  labels: Labels;
}

export const asList = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** The column a key names; throws, naming it, where the query does not give it (a definition `validateDashboard` passed never does). */
export function columnOf(columns: readonly Column[], key: string | undefined): Column {
  const found = columns.find((c) => c.key === key);
  if (!found) throw new Error(`The panel draws the column ${JSON.stringify(key)}, which its query does not give.`);
  return found;
}

/** A table of some columns of the rows, headed by the columns' titles, formatted as the chart formats them. */
export function tableOf(columns: readonly Column[], keys: readonly string[], rows: readonly Row[], locale: string): TableData {
  const used = keys.map((key) => columnOf(columns, key));
  return {
    headers: used.map((c) => c.title),
    rows: rows.map((row) => used.map((c) => formatCell(c, row[c.key], locale))),
  };
}

/** The numbers an axis shows: in the columns' unit where they share one, else plain. */
export function sharedUnit(columns: readonly Column[]): string | undefined {
  const units = new Set(columns.map((c) => c.unit));
  return units.size === 1 ? [...units][0] : undefined;
}

/** What every cartesian chart has: its colours, its legend, its tooltip's look and its grid. */
export function frame(colors: ThemeColors) {
  return {
    color: colors.series,
    backgroundColor: "transparent",
    textStyle: { color: colors.text },
    animation: false,
    legend: { top: 0, textStyle: { color: colors.muted }, icon: "roundRect" },
    grid: { top: 36, left: 8, right: 12, bottom: 8, containLabel: true },
  };
}

/** The look of a tooltip: the product's surface, text and grid colours. */
export function tooltipLook(colors: ThemeColors) {
  return {
    backgroundColor: colors.surface,
    borderColor: colors.grid,
    textStyle: { color: colors.text },
    confine: true,
    extraCssText: "box-shadow:none;",
  };
}

/** What a tooltip row is: a colour, a name and a figure, each given as text. */
export interface TipLine {
  color: string;
  name: string;
  value: string;
}

/** A tooltip's HTML: every string escaped, so nothing from a definition or a row makes an element. */
export function tipHtml(heading: string, lines: readonly TipLine[]): string {
  const rows = lines
    .map(
      (l) =>
        `<div style="display:flex;gap:.75em;align-items:center;justify-content:space-between">` +
        `<span><span style="display:inline-block;width:.6em;height:.6em;border-radius:50%;margin-right:.4em;background:${escapeHtml(l.color)}"></span>${escapeHtml(l.name)}</span>` +
        `<b>${escapeHtml(l.value)}</b></div>`,
    )
    .join("");
  return `<div style="font-weight:600;margin-bottom:.25em">${escapeHtml(heading)}</div>${rows}`;
}

interface TipParam {
  seriesIndex?: number;
  color?: unknown;
  seriesName?: string;
  value?: unknown;
  name?: string;
}

/**
 * The tooltip of a chart on a category axis: the category (as the chart formats it) and, for each series the
 * chart draws from a column, that column's figure in the row. `seriesColumns[i]` is the column series `i` draws,
 * or `undefined` for a series with no figure of its own (a band).
 */
export function axisTooltip(
  xColumn: Column,
  xKey: string,
  seriesColumns: readonly (Column | undefined)[],
  locale: string,
  colors: ThemeColors,
) {
  return {
    ...tooltipLook(colors),
    trigger: "axis",
    formatter: (raw: unknown): string => {
      const params = (Array.isArray(raw) ? raw : [raw]) as TipParam[];
      const first = params[0];
      const row = (first?.value ?? {}) as Row;
      const lines: TipLine[] = [];
      for (const p of params) {
        const column = p.seriesIndex === undefined ? undefined : seriesColumns[p.seriesIndex];
        if (!column) continue;
        const value = ((p.value ?? {}) as Row)[column.key];
        lines.push({ color: String(p.color ?? colors.text), name: column.title, value: formatCell(column, value, locale) });
      }
      return tipHtml(formatCell(xColumn, row[xKey], locale), lines);
    },
  };
}

/** The category axis and the value axis of a cartesian chart. */
export function axes(
  xColumn: Column,
  valueColumns: readonly Column[],
  locale: string,
  colors: ThemeColors,
  options: { scale?: boolean; everyLabel?: boolean } = {},
) {
  const unit = sharedUnit(valueColumns);
  return {
    xAxis: {
      type: "category",
      axisLabel: {
        color: colors.muted,
        formatter: (value: string) => formatCell(xColumn, value, locale),
        ...(options.everyLabel ? { interval: 0, width: 72, overflow: "break", hideOverlap: true } : {}),
      },
      axisLine: { lineStyle: { color: colors.grid } },
      axisTick: { lineStyle: { color: colors.grid } },
    },
    yAxis: {
      type: "value",
      ...(options.scale ? { scale: true } : {}),
      axisLabel: { color: colors.muted, formatter: (value: number) => formatNumber(value, unit, locale) },
      splitLine: { lineStyle: { color: colors.grid } },
    },
  };
}
