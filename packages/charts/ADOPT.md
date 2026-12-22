# Adopting @themaestro/charts

## 1. What it is for

A product draws a dashboard its people can read: lines, bars, stacked bars, a waterfall, a Sankey, bars against a
reference, a line with a shaded band, and figure tiles with a sparkline. This block is the React side of
`@themaestro/dashboards`: it takes what `resolveDashboard` gives (each panel with its rows) and draws it with Apache
ECharts, in the product's own colours, light and dark, with every figure also as a table and every number and date in
the reader's locale.

It does not fetch or compute a figure, decide who may see one, or carry a colour, a font or a text of any product's.
It names no CSS framework: it works beside Tailwind 3, Tailwind 4 or none.

## 2. What you need first

- **React 19 or later and `react-dom`**, as peer dependencies. It works in Next 15 and Next 16: every component that
  touches the browser is marked `"use client"`.
- **A resolved dashboard**, from `@themaestro/dashboards` on your server (its `ADOPT.md` says how), or rows and
  columns you give a `<ChartPanel>` yourself.
- **Your colours as custom properties**, written as your product writes them (for example with `light-dark()`), and
  a `color-scheme` set on the page.
- **Your locale**, a BCP 47 tag such as `nl-NL`. The block never guesses it: without one it throws.
- Nothing secret. The block reads nothing from the environment.

## 3. How to take it in

The steps follow ADR-0091 §6; steps 1 to 3 are those of `@themaestro/dashboards`, which this block draws.

1. **Write your catalogue of queries**, or cite the decision that says which figures your product offers (see the
   dashboards `ADOPT.md`). A query reads only what the reader may see.
2. **Add the packages, pinned in your lock file.**
   ```
   npm install --save-exact @themaestro/charts @themaestro/dashboards
   ```
   `@themaestro/charts` takes `@themaestro/dashboards` at its own version, for the definition's types alone, from its
   `./definition` subpath: nothing of the server side reaches a browser bundle.
3. **Give the store and mount the tools**, or leave them out (dashboards `ADOPT.md`, step 5).
4. **Resolve a dashboard on the server, in the reader's context, and hand the result to the page.** The resolved
   dashboard is plain data and crosses from a server component to a client component as it is.
   ```tsx
   // a server component
   const resolved = await resolveDashboard(stored.definition, catalogue, context);
   return <DashboardView resolved={resolved} locale="nl-NL" />;
   ```
   ```tsx
   // DashboardView.tsx
   "use client";
   import { ChartTheme, Dashboard } from "@themaestro/charts";
   import "@themaestro/charts/styles.css";
   ```
5. **Name your tokens in `<ChartTheme>`, and give the locale.** Each role names a custom property your product
   already has; a role you leave out takes its `--mc-*` property, whose defaults `styles.css` gives.
   ```tsx
   <ChartTheme
     tokens={{
       series: ["--color-chart-1", "--color-chart-2", "--color-chart-3"], // up to 8, in order
       text: "--color-ink",
       muted: "--color-ink-soft",
       grid: "--color-line",
       surface: "--color-surface",
       positive: "--color-good",
       negative: "--color-bad",
       reference: "--color-ink",
       band: "--color-chart-1",
     }}
   >
     <Dashboard resolved={resolved} locale="nl-NL" headingLevel={2} />
   </ChartTheme>
   ```
   Each token is read through a hidden probe element, so `light-dark()`, `oklch()` and a `var()` inside another all
   give a colour the canvas can use. It is read again, with no reload, when `prefers-color-scheme` changes or when
   the `class`, `style` or `data-theme` of `<html>` does. A page that sets `color-scheme` the way your product does
   needs nothing more. Without a `<ChartTheme>`, the `--mc-*` properties are used.
   - **`locale` must be given**, to `<Dashboard>` and to `<ChartPanel>`. A currency unit (`EUR`) is shown as that
     currency, `percent` as a percentage of a fraction (`0.125` is `12.5%`), `count` as a number, a product's own
     unit word after the number, and a time as `Intl.DateTimeFormat` gives it, as finely as the text names it.
   - **The words the block puts on the page** (*Table*, the chart's label, *Running figure*, *Range*) are English;
     give your own with `labels={{ table: "Tabel", … }}`.
   - **The table is rendered on the server.** Every panel's figures are a `<table>` in the HTML, with the columns'
     titles as headers, formatted as the chart is. A page exported statically, or shown before its script runs, holds
     its figures. A *Table* button shows it; the chart is `role="img"` and its label says the table holds the figures.
     `styles.css` hides a closed table without removing it, so a screen reader still reads it: without the stylesheet
     the tables are simply always visible.
   - **ECharts weighs what a page takes.** It is imported from `echarts/core` with only the line, bar, Sankey and
     custom charts, the grid, tooltip, legend and dataset components and the canvas renderer, and only on the
     client, when the first chart draws: a page with no chart loads none. Those modules are about **600 KB
     minified, about 205 KB gzipped** (ECharts 6.1.0, measured by bundling `dist/echarts.js`), on top of React. Put
     the dashboard on a page of its own, or load the component with `next/dynamic`, so other pages do not carry it.
6. **The checks, in your product:**
   - a definition with a figure or an unknown key is refused, and a stale save is refused (dashboards);
   - a query run in the reader's scope alone (dashboards);
   - **the same page in light and dark:** switch `prefers-color-scheme` and your `data-theme` or class, and the
     charts change colour with no reload;
   - **the table read by a screen reader:** the chart is announced as an image that points to the table, and the
     table's headers are the columns' titles;
   - a title or a category that holds `<img src=x onerror=alert(1)>` is shown as those characters in the title, the
     axis, the tooltip and the table, and makes no element.

## 4. How to try it

Run the example in this repository: `npm ci && npm run example`, then open `examples/dashboards/dist/index.html`. It
is one static page that draws a dashboard of an invented company, `acme`, with every kind, in light and dark (the
switch at its top, or your system's setting), with each panel's definition under it. To try it in your product, render
one `<ChartPanel panel columns rows locale />` with a few rows of your own, and check the colours in both schemes.

## 5. How to leave it

Remove `<ChartTheme>`, `<Dashboard>`, `<ChartPanel>`, the stylesheet import and the package. Nothing else of your
product changes, because the block holds no state and keeps nothing: your catalogue, your store and your tokens are
yours. The dashboards stay stored as definitions; whatever draws them next takes the same data.
