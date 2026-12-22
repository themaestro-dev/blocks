/**
 * The one place ECharts is imported, and only what the kinds use: the core, the four charts (line and bar for most
 * kinds, Sankey, and custom for a waterfall's bars and a band's polygon), the grid, tooltip, legend and dataset
 * components, and the canvas renderer. It is loaded on the client alone, when a chart first draws.
 */
import { BarChart, CustomChart, LineChart, SankeyChart } from "echarts/charts";
import { DatasetComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { init, use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";

use([LineChart, BarChart, SankeyChart, CustomChart, GridComponent, TooltipComponent, LegendComponent, DatasetComponent, CanvasRenderer]);

export { init };
