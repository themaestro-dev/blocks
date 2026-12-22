import type { Built } from "../types.js";
import { asList, axes, axisTooltip, columnOf, frame, tableOf, type BuildInput } from "./common.js";

/** `line`: one line per column of `y`, in the order given, over the categories or times of `x`. */
export function buildLine(input: BuildInput): Built {
  return cartesian(input, "line");
}

/** `line` and `bar` differ in the series' type alone. */
export function cartesian({ panel, columns, rows, locale, colors }: BuildInput, type: "line" | "bar"): Built {
  const xKey = asList(panel.encode.x)[0] as string;
  const yKeys = asList(panel.encode.y);
  const xColumn = columnOf(columns, xKey);
  const yColumns = yKeys.map((key) => columnOf(columns, key));
  const table = tableOf(columns, [xKey, ...yKeys], rows, locale);
  return {
    table,
    option: {
      ...frame(colors),
      dataset: { dimensions: [xKey, ...yKeys], source: rows },
      tooltip: axisTooltip(xColumn, xKey, yColumns, locale, colors),
      ...axes(xColumn, yColumns, locale, colors, { scale: type === "line" }),
      series: yColumns.map((column) => ({
        type,
        name: column.title,
        encode: { x: xKey, y: column.key },
        ...(type === "line" ? { showSymbol: rows.length <= 40, smooth: false } : {}),
      })),
    },
  };
}
