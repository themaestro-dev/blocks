// Checks the architecture model as LikeC4 exports it (`likec4 export json`), after `likec4 validate`:
// the model has the product's own element, and every element tagged #block says what it gives, its
// contract and how to take it into use (ADR-0081 §3.2). `likec4` itself passes a block that says
// nothing. A stub stands for another product's element and is never a block.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The product's name: the LikeC4 project's, the product element's and the start of every id. */
export const PRODUCT = "blocks";
/** What every block says; `topic` is the one it may leave out. */
export const REQUIRED = /** @type {const} */ (["gives", "contract", "adopt"]);

/**
 * @typedef {{ id: string, tags?: string[] | null, metadata?: Record<string, string | string[]> | null }} Element
 * @typedef {{ elements?: Record<string, Element> }} Model
 */

/**
 * An element's id on the map: the product's name, and below it the LikeC4 fully qualified name.
 *
 * @param {string} fqn
 */
export function elementId(fqn) {
  if (fqn === PRODUCT) return PRODUCT;
  return `${PRODUCT}/${fqn.startsWith(`${PRODUCT}.`) ? fqn.slice(PRODUCT.length + 1) : fqn}`;
}

/**
 * The elements the model marks as blocks.
 *
 * @param {Model} model
 * @returns {Element[]}
 */
export function blocks(model) {
  return Object.values(model.elements ?? {}).filter(
    (e) => (e.tags ?? []).includes("block") && !(e.tags ?? []).includes("stub"),
  );
}

/**
 * @param {Model} model
 * @returns {string[]} what is wrong, each naming its element; empty when the model passes
 */
export function problems(model) {
  /** @type {string[]} */
  const found = [];
  if (!model.elements?.[PRODUCT]) found.push(`the model has no element named ${PRODUCT}, the product's own`);
  for (const e of blocks(model)) {
    // A key written more than once is exported as a list, and the first counts.
    const missing = REQUIRED.filter((key) => !String([e.metadata?.[key]].flat()[0] ?? "").trim());
    if (missing.length > 0) found.push(`${elementId(e.id)} is tagged #block and is missing ${missing.join(", ")}`);
  }
  return found;
}

function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: check-architecture.mjs <the model exported as JSON>");
  /** @type {Model} */
  const model = JSON.parse(readFileSync(file, "utf8"));
  const found = problems(model);
  for (const problem of found) console.log(`::error::${problem}`);
  if (found.length > 0) process.exit(1);
  const marked = blocks(model).map((e) => elementId(e.id));
  console.log(`${PRODUCT}: ${marked.length} building block(s), each complete: ${marked.join(", ") || "none"}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
