"use client";

import type { Column, Panel } from "@themaestro/dashboards/definition";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Chart } from "./chart.js";
import { assertLocale } from "./format.js";
import { buildPanel } from "./kinds/index.js";
import { DataTable, Heading } from "./parts.js";
import { Tile } from "./tile.js";
import { ChartTheme, useTheme } from "./theme.js";
import { DEFAULT_LABELS, type Built, type Labels, type Row } from "./types.js";

export interface ChartPanelProps {
  panel: Panel;
  columns: readonly Column[];
  rows: readonly Row[];
  /** A BCP 47 tag such as `nl-NL`. Given by the product, never guessed. */
  locale: string;
  /** The level of the panel's title; 3 by default. */
  headingLevel?: number;
  /** The words the package puts on the page, where the product's language is not English. */
  labels?: Partial<Labels>;
  /** Anything the product shows under the panel. */
  footer?: ReactNode;
}

/**
 * One panel as a `<figure>`: its title, its chart, a *Table* button, and its figures as a `<table>`, formatted as the
 * chart formats them. The chart is built from the panel's `encode` and the rows, never from anything else in the
 * definition; a `tile` is drawn as a figure tile. Without a `<ChartTheme>` above, the package's `--mc-*` colours are used.
 */
export function ChartPanel(props: ChartPanelProps) {
  const theme = useTheme();
  if (!theme)
    return (
      <ChartTheme>
        <ChartPanelInner {...props} />
      </ChartTheme>
    );
  return <ChartPanelInner {...props} />;
}

function ChartPanelInner(props: ChartPanelProps) {
  assertLocale(props.locale);
  return props.panel.kind === "tile" ? <Tile {...props} /> : <KindPanel {...props} />;
}

function KindPanel({ panel, columns, rows, locale, headingLevel = 3, labels: given, footer }: ChartPanelProps) {
  const theme = useTheme()!;
  const labels = useMemo<Labels>(() => ({ ...DEFAULT_LABELS, ...given }), [given]);
  const [open, setOpen] = useState(false);
  const tableId = useId();

  const built = useMemo<Built>(() => {
    try {
      return buildPanel({ panel, columns, rows, locale, colors: theme.colors, labels });
    } catch (error) {
      return {
        option: null,
        notice: `${labels.cannotDraw} ${error instanceof Error ? error.message : ""}`.trim(),
        table: { headers: columns.map((c) => c.title), rows: [] },
      };
    }
  }, [panel, columns, rows, locale, theme.colors, labels]);

  const shown = open || built.option === null;
  return (
    <figure className="mc-panel" data-kind={panel.kind}>
      <div className="mc-panel-head">
        <Heading level={headingLevel} className="mc-panel-title">
          {panel.title}
        </Heading>
        <button type="button" className="mc-table-button" aria-expanded={shown} aria-controls={tableId} onClick={() => setOpen(!open)}>
          {labels.table}
        </button>
      </div>
      {panel.note ? <p className="mc-panel-note">{panel.note}</p> : null}
      {built.option ? (
        <Chart option={built.option} label={labels.chartDescription(panel.title)} />
      ) : (
        <p className="mc-notice">{built.notice}</p>
      )}
      <div id={tableId} className="mc-table-wrap" data-open={shown}>
        <DataTable table={built.table} caption={panel.title} />
      </div>
      {footer}
    </figure>
  );
}
