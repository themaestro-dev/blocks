"use client";

import { useId, useMemo, useState } from "react";
import { Chart } from "./chart.js";
import { formatCell, formatNumber, isFigure } from "./format.js";
import { asList, columnOf, tableOf } from "./kinds/common.js";
import { DataTable, Heading } from "./parts.js";
import type { ChartPanelProps } from "./panel.js";
import { useTheme, type ThemeColors } from "./theme.js";
import { DEFAULT_LABELS, type ChartOption, type Labels } from "./types.js";

/** A sparkline: one line over its points, with no axes, no legend and no tooltip. */
export function sparkOption(xs: readonly unknown[], ys: readonly unknown[], colors: ThemeColors): ChartOption {
  return {
    animation: false,
    backgroundColor: "transparent",
    color: [colors.series[0]],
    grid: { top: 3, bottom: 3, left: 3, right: 3 },
    xAxis: { type: "category", show: false, data: xs },
    yAxis: { type: "value", show: false, scale: true },
    // A point with no figure is a gap in the line, never a 0.
    series: [{ type: "line", data: ys.map((y) => (isFigure(y) ? y : null)), showSymbol: false, lineStyle: { width: 2 } }],
  };
}

/**
 * The figure tile: the last row's `value` in its column's unit and the reader's locale, its `delta` with its sign in
 * the positive or the negative colour, and a sparkline of `spark_y` over `spark_x`. A tile with neither shows the
 * figure alone. Its table lists the sparkline's points.
 */
export function Tile({ panel, columns, rows, locale, headingLevel = 3, labels: given, footer }: ChartPanelProps) {
  const theme = useTheme()!;
  const labels = useMemo<Labels>(() => ({ ...DEFAULT_LABELS, ...given }), [given]);
  const [open, setOpen] = useState(false);
  const tableId = useId();

  const valueKey = asList(panel.encode.value)[0] as string;
  const deltaKey = asList(panel.encode.delta)[0];
  const sparkX = asList(panel.encode.spark_x)[0];
  const sparkY = asList(panel.encode.spark_y)[0];
  const last = rows[rows.length - 1];

  const spark = useMemo(() => {
    if (sparkX === undefined || sparkY === undefined || rows.length === 0) return undefined;
    return {
      option: sparkOption(
        rows.map((row) => row[sparkX]),
        rows.map((row) => row[sparkY]),
        theme.colors,
      ),
      table: tableOf(columns, [sparkX, sparkY], rows, locale),
    };
  }, [sparkX, sparkY, rows, columns, locale, theme.colors]);

  const valueColumn = columnOf(columns, valueKey);
  const deltaColumn = deltaKey === undefined ? undefined : columnOf(columns, deltaKey);
  // A change that is missing (null, or not a number) is not shown: never as 0%, never in a colour.
  const delta = deltaKey === undefined || last === undefined || !isFigure(last[deltaKey]) ? undefined : last[deltaKey];
  const deltaColor = delta === undefined || delta === 0 ? undefined : delta > 0 ? theme.vars.positive : theme.vars.negative;

  return (
    <figure className="mc-panel mc-tile" data-kind="tile">
      <div className="mc-panel-head">
        <Heading level={headingLevel} className="mc-panel-title">
          {panel.title}
        </Heading>
        {spark ? (
          <button type="button" className="mc-table-button" aria-expanded={open} aria-controls={tableId} onClick={() => setOpen(!open)}>
            {labels.table}
          </button>
        ) : null}
      </div>
      {panel.note ? <p className="mc-panel-note">{panel.note}</p> : null}
      {last === undefined ? (
        <p className="mc-notice">{labels.noRows}</p>
      ) : (
        <p className="mc-tile-figure">
          <span className="mc-tile-value">{isFigure(last[valueKey]) ? formatCell(valueColumn, last[valueKey], locale) : "\u2013"}</span>
          {delta !== undefined && deltaColumn ? (
            <span
              className="mc-tile-delta"
              data-sign={delta > 0 ? "positive" : delta < 0 ? "negative" : "none"}
              style={deltaColor ? { color: deltaColor } : undefined}
            >
              {formatNumber(delta, deltaColumn.unit, locale, true)}
            </span>
          ) : null}
        </p>
      )}
      {spark ? (
        <>
          <Chart option={spark.option} label={labels.chartDescription(panel.title)} className="mc-chart mc-spark" />
          <div id={tableId} className="mc-table-wrap" data-open={open}>
            <DataTable table={spark.table} caption={panel.title} />
          </div>
        </>
      ) : null}
      {footer}
    </figure>
  );
}
