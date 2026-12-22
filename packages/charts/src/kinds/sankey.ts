import { formatNumber, isFigure } from "../format.js";
import type { Built } from "../types.js";
import { asList, columnOf, frame, tableOf, tipHtml, tooltipLook, type BuildInput } from "./common.js";

/** Whether flows from sources to targets run in a circle (a flow from a place to itself included). */
export function hasLoop(flows: readonly { source: string; target: string }[]): boolean {
  const next = new Map<string, string[]>();
  for (const { source, target } of flows) next.set(source, [...(next.get(source) ?? []), target]);
  const state = new Map<string, "open" | "done">();
  const visit = (node: string): boolean => {
    if (state.get(node) === "open") return true;
    if (state.get(node) === "done") return false;
    state.set(node, "open");
    for (const target of next.get(node) ?? []) if (visit(target)) return true;
    state.set(node, "done");
    return false;
  };
  return [...next.keys()].some(visit);
}

/**
 * `sankey`: the nodes and the flows between them, in the series colours. ECharts cannot draw flows that run in a
 * circle, so a panel whose rows form a loop says so and still gives its table: each flow from, to and its value.
 */
export function buildSankey({ panel, columns, rows, locale, colors, labels }: BuildInput): Built {
  const sourceKey = asList(panel.encode.source)[0] as string;
  const targetKey = asList(panel.encode.target)[0] as string;
  const valueKey = asList(panel.encode.value)[0] as string;
  const valueColumn = columnOf(columns, valueKey);
  const table = tableOf(columns, [sourceKey, targetKey, valueKey], rows, locale);
  // A flow with no figure is not drawn (the table shows it blank), and the panel says so.
  const drawn = rows.filter((row) => isFigure(row[valueKey]));
  const flows = drawn.map((row) => ({ source: String(row[sourceKey]), target: String(row[targetKey]), value: row[valueKey] as number }));
  if (hasLoop(flows)) return { option: null, notice: labels.loop, table };

  const names = [...new Set(flows.flatMap((f) => [f.source, f.target]))];
  return {
    table,
    ...(drawn.length === rows.length ? {} : { notice: labels.missing }),
    option: {
      ...frame(colors),
      legend: { show: false },
      tooltip: {
        ...tooltipLook(colors),
        trigger: "item",
        formatter: (raw: unknown): string => {
          const p = raw as { dataType?: string; name?: string; value?: number; data?: { source?: string; target?: string; value?: number }; color?: unknown };
          const color = typeof p.color === "string" ? p.color : colors.text;
          if (p.dataType === "edge")
            return tipHtml(`${p.data?.source ?? ""} \u2192 ${p.data?.target ?? ""}`, [
              { color, name: valueColumn.title, value: formatNumber(p.data?.value ?? 0, valueColumn.unit, locale) },
            ]);
          return tipHtml(p.name ?? "", [{ color, name: valueColumn.title, value: formatNumber(p.value ?? 0, valueColumn.unit, locale) }]);
        },
      },
      series: [
        {
          type: "sankey",
          left: 8,
          right: 110,
          top: 8,
          bottom: 8,
          nodeGap: 12,
          data: names.map((name) => ({ name })),
          links: flows,
          label: { color: colors.text },
          lineStyle: { color: "gradient", opacity: 0.4, curveness: 0.5 },
          emphasis: { focus: "adjacency" },
        },
      ],
    },
  };
}
