import type { Built } from "../types.js";
import { asList, axes, axisTooltip, columnOf, frame, tableOf, type BuildInput } from "./common.js";

/** `stacked_bar`: one stack per column of `y`, and the `total` column, where there is one, as a line over the stacks. */
export function buildStackedBar({ panel, columns, rows, locale, colors }: BuildInput): Built {
  const xKey = asList(panel.encode.x)[0] as string;
  const yKeys = asList(panel.encode.y);
  const totalKey = asList(panel.encode.total)[0];
  const xColumn = columnOf(columns, xKey);
  const yColumns = yKeys.map((key) => columnOf(columns, key));
  const totalColumn = totalKey === undefined ? undefined : columnOf(columns, totalKey);
  const keys = totalKey === undefined ? yKeys : [...yKeys, totalKey];
  const drawn = totalColumn ? [...yColumns, totalColumn] : yColumns;
  return {
    table: tableOf(columns, [xKey, ...keys], rows, locale),
    option: {
      ...frame(colors),
      dataset: { dimensions: [xKey, ...keys], source: rows },
      tooltip: axisTooltip(xColumn, xKey, drawn, locale, colors),
      ...axes(xColumn, drawn, locale, colors),
      series: [
        ...yColumns.map((column) => ({
          type: "bar",
          name: column.title,
          stack: "stack",
          encode: { x: xKey, y: column.key },
        })),
        ...(totalColumn
          ? [
              {
                type: "line",
                name: totalColumn.title,
                z: 3,
                encode: { x: xKey, y: totalColumn.key },
                lineStyle: { color: colors.text, width: 2 },
                itemStyle: { color: colors.text },
                symbol: "circle",
                symbolSize: 6,
              },
            ]
          : []),
      ],
    },
  };
}
