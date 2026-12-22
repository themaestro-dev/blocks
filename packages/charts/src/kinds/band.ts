import { isFigure } from "../format.js";
import type { Built } from "../types.js";
import { asList, axes, axisTooltip, columnOf, frame, tableOf, type BuildInput } from "./common.js";

/** The part of ECharts' custom-series API the band uses. */
interface BandApi {
  coord(point: [number, number]): number[];
}

/**
 * `band`: the lines of `y`, over a band shaded between `low` and `high` in the band colour. The table holds `low`,
 * `high` and each `y`. The band is a polygon drawn by ECharts' custom series, under the lines.
 */
export function buildBand({ panel, columns, rows, locale, colors, labels }: BuildInput): Built {
  const xKey = asList(panel.encode.x)[0] as string;
  const yKeys = asList(panel.encode.y);
  const lowKey = asList(panel.encode.low)[0] as string;
  const highKey = asList(panel.encode.high)[0] as string;
  const xColumn = columnOf(columns, xKey);
  const yColumns = yKeys.map((key) => columnOf(columns, key));
  const lowColumn = columnOf(columns, lowKey);
  const highColumn = columnOf(columns, highKey);
  const lows = rows.map((row) => row[lowKey] as number);
  const highs = rows.map((row) => row[highKey] as number);
  // A row without a low or a high leaves a hole in the band that cannot be drawn honestly: the band is left out, the
  // lines are drawn, and the panel says so.
  const bounded = rows.length > 0 && [...lows, ...highs].every(isFigure);

  return {
    table: tableOf(columns, [xKey, ...yKeys, lowKey, highKey], rows, locale),
    ...(bounded || rows.length === 0 ? {} : { notice: labels.missing }),
    option: {
      ...frame(colors),
      dataset: { dimensions: [xKey, ...yKeys, lowKey, highKey], source: rows },
      tooltip: axisTooltip(xColumn, xKey, [...yColumns, undefined], locale, colors),
      ...axes(xColumn, [...yColumns, lowColumn, highColumn], locale, colors, { scale: true }),
      series: [
        ...yColumns.map((column) => ({
          type: "line",
          name: column.title,
          z: 2,
          encode: { x: xKey, y: column.key },
          showSymbol: rows.length <= 40,
        })),
        ...(!bounded
          ? []
          : [
              {
                type: "custom",
                name: labels.range,
                z: 1,
                silent: true,
                // One item that carries the band's extremes, so the value axis spans the whole band; its x is the
                // first category, so that it adds none of its own.
                encode: { x: 0, y: [1, 2] },
                data: [[rows[0]?.[xKey], Math.min(...lows), Math.max(...highs)]],
                itemStyle: { color: colors.band, opacity: 0.25 },
                renderItem: (_params: unknown, api: BandApi) => {
                  const upper = highs.map((value, i) => api.coord([i, value]));
                  const lower = lows.map((value, i) => api.coord([i, value])).reverse();
                  return {
                    type: "polygon",
                    shape: { points: [...upper, ...lower] },
                    style: { fill: colors.band, opacity: 0.25 },
                    silent: true,
                  };
                },
              },
            ]),
      ],
    },
  };
}
