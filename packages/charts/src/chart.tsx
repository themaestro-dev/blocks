"use client";

import { useEffect, useRef } from "react";
import type { ChartOption } from "./types.js";

/** What of an ECharts instance the package uses. */
interface Instance {
  setOption(option: ChartOption, notMerge: boolean): void;
  resize(): void;
  dispose(): void;
}

/**
 * A canvas ECharts draws an option on. ECharts is imported when the chart first mounts, so a page without a chart
 * loads none of it and the server never does. The element is the chart's picture: `role="img"`, labelled with what
 * the panel's table holds. A new option replaces the old, so a change of colour scheme redraws it as it is.
 */
export function Chart({ option, label, className }: { option: ChartOption; label: string; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<Instance | null>(null);
  const latest = useRef(option);

  useEffect(() => {
    latest.current = option;
    instance.current?.setOption(option, true);
  }, [option]);

  useEffect(() => {
    let gone = false;
    let observer: ResizeObserver | undefined;
    void import("./echarts.js").then(({ init }) => {
      const element = host.current;
      if (gone || !element) return;
      const chart = init(element, undefined, { renderer: "canvas" }) as unknown as Instance;
      instance.current = chart;
      chart.setOption(latest.current, true);
      if (typeof ResizeObserver !== "undefined") {
        observer = new ResizeObserver(() => chart.resize());
        observer.observe(element);
      }
    });
    return () => {
      gone = true;
      observer?.disconnect();
      instance.current?.dispose();
      instance.current = null;
    };
  }, []);

  return <div ref={host} className={className ?? "mc-chart"} role="img" aria-label={label} />;
}
