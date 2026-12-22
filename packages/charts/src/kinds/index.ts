import type { PanelKind } from "@themaestro/dashboards/definition";
import type { Built } from "../types.js";
import { buildBand } from "./band.js";
import { buildBarReference } from "./bar-reference.js";
import { buildBar } from "./bar.js";
import type { BuildInput } from "./common.js";
import { buildLine } from "./line.js";
import { buildSankey } from "./sankey.js";
import { buildStackedBar } from "./stacked-bar.js";
import { buildWaterfall } from "./waterfall.js";

/** Every kind but the tile, which is not a chart of its own (`tile.tsx`). */
export const BUILDERS: Readonly<Partial<Record<PanelKind, (input: BuildInput) => Built>>> = {
  line: buildLine,
  bar: buildBar,
  stacked_bar: buildStackedBar,
  bar_reference: buildBarReference,
  band: buildBand,
  waterfall: buildWaterfall,
  sankey: buildSankey,
};

/** The option and the table of a panel, from its `encode` and its rows alone. */
export function buildPanel(input: BuildInput): Built {
  const build = BUILDERS[input.panel.kind];
  if (!build) throw new Error(`The kind ${JSON.stringify(input.panel.kind)} is not one this version draws.`);
  return build(input);
}
