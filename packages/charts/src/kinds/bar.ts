import type { Built } from "../types.js";
import type { BuildInput } from "./common.js";
import { cartesian } from "./line.js";

/** `bar`: grouped bars, one series per column of `y`, in the order given. */
export function buildBar(input: BuildInput): Built {
  return cartesian(input, "bar");
}
