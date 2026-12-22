import { COLUMN_TYPES, LIMITS, PANEL_KINDS, type QueryDescriptor } from "./definition.js";
import { compileParams } from "./params.js";

/** A column's value as a query gives it, before the package has checked it against the column's type. */
export type Row = Record<string, unknown>;

/**
 * One of a product's queries: what a definition and an assistant see (`QueryDescriptor`) and the function that
 * computes the rows. `run` receives the reader's own context, which the package passes on and decides nothing with.
 */
export interface Query<Context = unknown> extends QueryDescriptor {
  run(context: Context, params: Record<string, string | number | boolean>): Row[] | Promise<Row[]>;
}

/** A product's catalogue of queries, as `defineCatalogue` gives it. */
export interface Catalogue<Q extends QueryDescriptor = QueryDescriptor> {
  readonly queries: readonly Q[];
  get(name: string): Q | undefined;
}

const NAME = new RegExp(LIMITS.queryNamePattern);

/** The keywords a query's parameter may use: a scalar, an enumeration, and the bounds of a scalar. */
const PROPERTY_KEYWORDS = new Set([
  "type",
  "enum",
  "const",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "pattern",
  "default",
  "title",
  "description",
]);
const SCALAR_TYPES = new Set(["string", "number", "integer", "boolean"]);
const OBJECT_KEYWORDS = new Set(["type", "properties", "required", "additionalProperties", "title", "description"]);

const isScalar = (value: unknown) => ["string", "number", "boolean"].includes(typeof value);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Why a parameters schema is not an object of scalar properties, or `undefined` where it is. */
function paramsProblem(schema: unknown): string | undefined {
  if (!isObject(schema)) return "its parameters schema is not an object";
  if (schema["type"] !== "object") return 'its parameters schema is not of `type: "object"`';
  for (const key of Object.keys(schema))
    if (!OBJECT_KEYWORDS.has(key)) return `its parameters schema uses \`${key}\`, which an object of scalar properties does not`;
  if (schema["additionalProperties"] !== undefined && schema["additionalProperties"] !== false)
    return "its parameters schema allows additional properties";
  const properties = schema["properties"] ?? {};
  if (!isObject(properties)) return "its parameters schema's `properties` is not an object";
  for (const [name, property] of Object.entries(properties)) {
    if (!isObject(property)) return `its parameter "${name}" is not a schema`;
    for (const key of Object.keys(property))
      if (!PROPERTY_KEYWORDS.has(key)) return `its parameter "${name}" uses \`${key}\`, which a scalar does not`;
    const { type, enum: choices } = property;
    if (type !== undefined && !(typeof type === "string" && SCALAR_TYPES.has(type)))
      return `its parameter "${name}" is not a string, number, integer or boolean`;
    if (choices !== undefined && !(Array.isArray(choices) && choices.length > 0 && choices.every(isScalar)))
      return `its parameter "${name}" has an enumeration that is not a list of strings, numbers or booleans`;
    if (type === undefined && choices === undefined && property["const"] === undefined)
      return `its parameter "${name}" is neither a scalar type nor an enumeration`;
  }
  const required = schema["required"];
  if (required !== undefined) {
    if (!Array.isArray(required) || !required.every((r) => typeof r === "string" && r in properties))
      return "its parameters schema requires a parameter it does not name";
  }
  return undefined;
}

/**
 * Makes a product's catalogue of queries. Throws, naming the query, for a name outside `[a-z][a-z0-9_.]*`, a name
 * given twice, a column without a type (or without a key or title, or given twice), a kind that is not one of the
 * package's, or a parameters schema that is not an object of scalar properties.
 */
export function defineCatalogue<Q extends QueryDescriptor>(queries: readonly Q[]): Catalogue<Q> {
  const byName = new Map<string, Q>();
  for (const query of queries) {
    const label = JSON.stringify(query?.name);
    if (typeof query?.name !== "string" || !NAME.test(query.name))
      throw new Error(`The query ${label} has a name outside [a-z][a-z0-9_.]*.`);
    if (byName.has(query.name)) throw new Error(`The query ${label} is given twice.`);
    if (typeof query.title !== "string" || query.title === "") throw new Error(`The query ${label} has no title.`);
    if (typeof query.description !== "string" || query.description === "")
      throw new Error(`The query ${label} has no description.`);
    if (!Array.isArray(query.columns) || query.columns.length === 0)
      throw new Error(`The query ${label} names no column.`);
    const keys = new Set<string>();
    for (const column of query.columns) {
      const key = JSON.stringify(column?.key);
      if (typeof column?.key !== "string" || column.key === "")
        throw new Error(`A column of the query ${label} has no key.`);
      if (keys.has(column.key)) throw new Error(`The query ${label} gives the column ${key} twice.`);
      keys.add(column.key);
      if (!COLUMN_TYPES.includes(column.type))
        throw new Error(`The column ${key} of the query ${label} has no type of time, category, number or boolean.`);
      if (typeof column.title !== "string" || column.title === "")
        throw new Error(`The column ${key} of the query ${label} has no title.`);
      if (column.unit !== undefined && (typeof column.unit !== "string" || column.unit === ""))
        throw new Error(`The column ${key} of the query ${label} has a unit that is not a word.`);
    }
    if (query.kinds !== undefined) {
      if (!Array.isArray(query.kinds) || query.kinds.length === 0 || !query.kinds.every((k) => PANEL_KINDS.includes(k)))
        throw new Error(`The query ${label} names a kind that is not one of ${PANEL_KINDS.join(", ")}.`);
    }
    const problem = paramsProblem(query.params);
    if (problem) throw new Error(`The query ${label} cannot be offered: ${problem}.`);
    try {
      compileParams(query);
    } catch (error) {
      throw new Error(`The query ${label} cannot be offered: its parameters schema does not compile (${(error as Error).message}).`, { cause: error });
    }
    byName.set(query.name, query);
  }
  const list = Object.freeze([...queries]);
  return Object.freeze({
    queries: list,
    get: (name: string) => byName.get(name),
  });
}
