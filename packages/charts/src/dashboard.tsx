"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import { assertLocale } from "./format.js";
import { ChartPanel } from "./panel.js";
import { Heading } from "./parts.js";
import { ChartTheme, useTheme } from "./theme.js";
import type { Labels, ResolvedDashboard, ResolvedPanel } from "./types.js";

export interface DashboardProps {
  resolved: ResolvedDashboard;
  /** A BCP 47 tag such as `nl-NL`. Given by the product, never guessed. */
  locale: string;
  /** The level of the dashboard's title (2 by default); its panels' titles are one level lower. */
  headingLevel?: number;
  labels?: Partial<Labels>;
  /** Anything the product shows under a panel, given the panel as resolved. */
  footer?: (panel: ResolvedPanel) => ReactNode;
}

/**
 * A resolved dashboard on a grid 12 columns wide: each panel at its layout, and one column, in the definition's
 * order, where the dashboard is narrow (a container query on its own width; no framework). A panel resolved with an
 * error shows its title and that error as text, and the others are drawn.
 */
export function Dashboard(props: DashboardProps) {
  const theme = useTheme();
  if (!theme)
    return (
      <ChartTheme>
        <DashboardInner {...props} />
      </ChartTheme>
    );
  return <DashboardInner {...props} />;
}

function DashboardInner({ resolved, locale, headingLevel = 2, labels, footer }: DashboardProps) {
  assertLocale(locale);
  const { definition, panels } = resolved;
  const titleId = useId();
  return (
    <section className="mc-dashboard" aria-labelledby={titleId}>
      <header className="mc-dashboard-head">
        <Heading level={headingLevel} className="mc-dashboard-title">
          <span id={titleId}>{definition.title}</span>
        </Heading>
        {definition.description ? <p className="mc-dashboard-description">{definition.description}</p> : null}
      </header>
      <div className="mc-grid">
        {panels.map((resolvedPanel) => {
          const { panel, columns } = resolvedPanel;
          const { x, y, w, h } = panel.layout;
          const style = { "--mc-col": `${x + 1} / span ${w}`, "--mc-row": `${y + 1} / span ${h}` } as CSSProperties;
          const under = footer?.(resolvedPanel);
          return (
            <div key={panel.id} className="mc-cell" data-panel={panel.id} style={style}>
              {resolvedPanel.error === undefined ? (
                <ChartPanel
                  panel={panel}
                  columns={columns}
                  rows={resolvedPanel.rows}
                  locale={locale}
                  headingLevel={headingLevel + 1}
                  {...(labels ? { labels } : {})}
                  footer={under}
                />
              ) : (
                <figure className="mc-panel mc-panel--error" data-kind={panel.kind}>
                  <div className="mc-panel-head">
                    <Heading level={headingLevel + 1} className="mc-panel-title">
                      {panel.title}
                    </Heading>
                  </div>
                  <p className="mc-error">{resolvedPanel.error}</p>
                  {under}
                </figure>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
