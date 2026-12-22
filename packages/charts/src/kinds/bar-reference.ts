import type { Built } from "../types.js";
import { asList, axes, axisTooltip, columnOf, frame, tableOf, type BuildInput } from "./common.js";

/**
 * `bar_reference`: a bar for each category, and a marker across it at its `reference`, in the reference colour. The
 * legend names both; the table has a column for each.
 */
export function buildBarReference({ panel, columns, rows, locale, colors }: BuildInput): Built {
  const xKey = asList(panel.encode.x)[0] as string;
  const yKey = asList(panel.encode.y)[0] as string;
  const referenceKey = asList(panel.encode.reference)[0] as string;
  const xColumn = columnOf(columns, xKey);
  const yColumn = columnOf(columns, yKey);
  const referenceColumn = columnOf(columns, referenceKey);
  return {
    table: tableOf(columns, [xKey, yKey, referenceKey], rows, locale),
    option: {
      ...frame(colors),
      legend: {
        ...frame(colors).legend,
        data: [{ name: yColumn.title }, { name: referenceColumn.title, icon: "rect" }],
      },
      dataset: { dimensions: [xKey, yKey, referenceKey], source: rows },
      tooltip: axisTooltip(xColumn, xKey, [yColumn, referenceColumn], locale, colors),
      ...axes(xColumn, [yColumn, referenceColumn], locale, colors, { everyLabel: true }),
      series: [
        { type: "bar", name: yColumn.title, encode: { x: xKey, y: yKey } },
        {
          type: "line",
          name: referenceColumn.title,
          z: 3,
          encode: { x: xKey, y: referenceKey },
          lineStyle: { width: 0, opacity: 0 },
          symbol: "rect",
          symbolSize: [28, 3],
          itemStyle: { color: colors.reference },
        },
      ],
    },
  };
}
