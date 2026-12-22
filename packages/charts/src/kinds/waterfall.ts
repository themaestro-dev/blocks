import { formatCell, formatNumber, isFigure } from "../format.js";
import type { Built } from "../types.js";
import { asList, columnOf, frame, tableOf, tipHtml, tooltipLook, type BuildInput } from "./common.js";

/**
 * One step of a waterfall: where it starts, where it ends (which is the running figure it leaves) and its own
 * figure. A figure that is missing is `undefined`, never a 0 and never NaN.
 */
export interface Step {
  label: string;
  start: number | undefined;
  end: number | undefined;
  delta: number | undefined;
  subtotal: boolean;
}

/**
 * The steps of a waterfall. Each step starts where the last ended; a row marked `subtotal` is drawn from zero to its
 * own figure, which the running figure then continues from. The first step starts at zero.
 *
 * A step whose figure is missing is not drawn, and the running figure is unknown after it, so the steps that follow
 * are not drawn either, until a subtotal gives a figure of its own to continue from.
 */
export function stepsOf(rows: readonly Record<string, unknown>[], xKey: string, yKey: string, subtotalKey: string | undefined): Step[] {
  let running: number | undefined = 0;
  return rows.map((row) => {
    const delta = isFigure(row[yKey]) ? row[yKey] : undefined;
    const subtotal = subtotalKey !== undefined && row[subtotalKey] === true;
    const start: number | undefined = subtotal ? (delta === undefined ? undefined : 0) : delta === undefined ? undefined : running;
    const end: number | undefined = subtotal ? delta : start === undefined || delta === undefined ? undefined : start + delta;
    running = end;
    return { label: String(row[xKey]), start, end, delta, subtotal };
  });
}

/**
 * `waterfall`: a bar for each step, floating from where the last ended, rising in the positive colour and falling
 * in the negative; a subtotal is drawn from zero in the first series colour. The table lists each step and the
 * running figure. The bars are drawn by ECharts' custom series, from `start` and `end` the steps hold.
 */
export function buildWaterfall({ panel, columns, rows, locale, colors, labels }: BuildInput): Built {
  const xKey = asList(panel.encode.x)[0] as string;
  const yKey = asList(panel.encode.y)[0] as string;
  const subtotalKey = asList(panel.encode.subtotal)[0];
  const xColumn = columnOf(columns, xKey);
  const yColumn = columnOf(columns, yKey);
  const steps = stepsOf(rows, xKey, yKey, subtotalKey);

  const base = tableOf(columns, [xKey, yKey], rows, locale);
  const table = {
    headers: [...base.headers, labels.running],
    rows: base.rows.map((cells, i) => {
      const end = steps[i]?.end;
      return [...cells, end === undefined ? "" : formatNumber(end, yColumn.unit, locale)];
    }),
  };

  const colorOf = (step: Step) => (step.subtotal ? (colors.series[0] ?? colors.text) : (step.delta ?? 0) < 0 ? colors.negative : colors.positive);
  const complete = steps.every((step) => step.start !== undefined && step.end !== undefined);

  return {
    table,
    ...(complete ? {} : { notice: labels.missing }),
    option: {
      ...frame(colors),
      legend: { show: false },
      tooltip: {
        ...tooltipLook(colors),
        trigger: "item",
        formatter: (raw: unknown): string => {
          const index = (raw as { dataIndex?: number }).dataIndex ?? -1;
          const step = steps[index];
          if (!step || step.delta === undefined || step.end === undefined) return "";
          return tipHtml(formatCell(xColumn, rows[index]?.[xKey], locale), [
            { color: colorOf(step), name: yColumn.title, value: formatNumber(step.delta, yColumn.unit, locale, !step.subtotal) },
            { color: colors.muted, name: labels.running, value: formatNumber(step.end, yColumn.unit, locale) },
          ]);
        },
      },
      xAxis: {
        type: "category",
        data: rows.map((row) => row[xKey]),
        axisLabel: { color: colors.muted, formatter: (value: string) => formatCell(xColumn, value, locale), interval: 0, width: 72, overflow: "break", hideOverlap: true },
        axisLine: { lineStyle: { color: colors.grid } },
        axisTick: { lineStyle: { color: colors.grid } },
      },
      yAxis: {
        type: "value",
        axisLabel: { color: colors.muted, formatter: (value: number) => formatNumber(value, yColumn.unit, locale) },
        splitLine: { lineStyle: { color: colors.grid } },
      },
      series: [
        {
          type: "custom",
          name: yColumn.title,
          encode: { x: 0, y: [1, 2] },
          data: steps.map((step, i) => ({
            // A step that cannot be drawn carries no figure at all (`null`, not a 0).
            value: [i, step.start ?? null, step.end ?? null],
            itemStyle: { color: colorOf(step) },
          })),
          renderItem: (_params: unknown, api: WaterfallApi) => {
            const index = api.value(0);
            if (!Number.isFinite(api.value(1)) || !Number.isFinite(api.value(2))) return undefined;
            const from = api.coord([index, api.value(1)]);
            const to = api.coord([index, api.value(2)]);
            const width = (api.size([1, 0])[0] ?? 20) * 0.6;
            return {
              type: "rect",
              shape: {
                x: (from[0] ?? 0) - width / 2,
                y: Math.min(from[1] ?? 0, to[1] ?? 0),
                width,
                height: Math.max(Math.abs((from[1] ?? 0) - (to[1] ?? 0)), 1),
              },
              style: api.style(),
            };
          },
        },
      ],
    },
  };
}

/** The part of ECharts' custom-series API the waterfall uses. */
interface WaterfallApi {
  value(dimension: number): number;
  coord(point: [number, number]): number[];
  size(point: [number, number]): number[];
  style(): Record<string, unknown>;
}
