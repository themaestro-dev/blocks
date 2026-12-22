# Changelog

All notable changes to this package are written here, newest first. Versions follow
[Semantic Versioning](https://semver.org/).

## 0.1.0 · 2026-12-22

The first version. It draws what `@themaestro/dashboards` defines, with Apache ECharts.

- `<ChartPanel panel columns rows locale />`: one panel as a `<figure>` with its title, its chart, a *Table* button and
  its figures as a `<table>`. The chart is built as an ECharts option from the panel's `encode` and the rows, and from
  nothing else in the definition. ECharts is imported from `echarts/core` with only the charts and components the
  kinds use (line, bar, Sankey and custom charts; grid, tooltip, legend and dataset; the canvas renderer), and only on
  the client, when a chart first draws.
- The eight kinds of `dashboard/1`: `line`, `bar` and `stacked_bar` (with its `total` as a line over the stacks);
  `waterfall` (each step from where the last ended, in the positive or negative colour, a subtotal from zero, and the
  running figure in the table); `sankey` (nodes and flows in the series colours; flows that run in a loop are
  not drawn, the panel says so and keeps its table); `bar_reference` (a marker across each bar at its reference);
  `band` (lines over a band shaded between `low` and `high`); and `tile` (the last row's figure, its change with its
  sign in the positive or negative colour, and a sparkline with no axes).
- `<Dashboard resolved locale headingLevel? />`: a resolved dashboard on a CSS grid 12 columns wide, each panel at
  its layout; one column, in the definition's order, where the dashboard is narrow (a container query); a panel
  resolved with an error shows its title and the error as text. The title and description are text above the grid,
  as a heading of the level the product sets. Both components take an optional `footer`, for what a product shows under a
  panel.
- `<ChartTheme tokens>`: the product names, for the series (up to 8), text, muted, grid, surface, positive,
  negative, reference and band roles, the custom properties it already has. Each is resolved through a hidden probe
  element, so `light-dark()`, `oklch()` and a nested `var()` give a colour the canvas can use, and resolved again, with
  no reload, when `prefers-color-scheme` changes or `class`, `style` or `data-theme` of `<html>` does. A role left
  unnamed takes its `--mc-*` property. `<ChartTheme>` also sets each `--mc-*` property it is given a token for to that
  token on its own element, so the panel's HTML (card, title, border, button) follows the product's colours too.
- Every panel is also a table, in the server-rendered HTML, with the columns' titles as headers and the figures
  formatted as the chart formats them. The chart's element is `role="img"` and its label says the table holds its
  figures.
- Numbers and dates in the locale the product gives (it is never guessed; a missing one throws): a currency code as
  that currency, `percent` as a percentage, `count` as a number, a time as `Intl.DateTimeFormat` gives it.
- Text stays text: a title, a note, a category or a series name reaches the page as React text, and reaches an ECharts
  tooltip escaped. No formatter, colour, style, HTML or function is read from a definition or a row.
- A figure that is missing (null, not a number, NaN) is shown as nothing, never as `NaN` or `0`: blank in the table, a gap
  in a line or a sparkline, a waterfall step not drawn (and the running figure unknown after it until a subtotal), a
  Sankey flow or a band that cannot be drawn left out, and the panel says so; a tile shows no change.
- `styles.css`: layout and the `--mc-*` defaults, and nothing else. No CSS framework; every class name begins `mc-`.
- `@themaestro/dashboards` is a dependency at the same version, imported only from its `./definition` subpath, for
  types. `react` and `react-dom` 19 or later are peer dependencies.
