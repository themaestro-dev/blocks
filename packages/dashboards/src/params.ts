import { Ajv, type ValidateFunction } from "ajv";
import type { QueryDescriptor } from "./definition.js";

const ajv = new Ajv({ allErrors: true, strict: true });
const compiled = new WeakMap<QueryDescriptor, ValidateFunction>();

/**
 * The query's own parameters schema, compiled once. A parameter the schema does not name is refused, whatever
 * the schema says about additional properties.
 */
export function compileParams(query: QueryDescriptor): ValidateFunction {
  let validate = compiled.get(query);
  if (!validate) {
    validate = ajv.compile({ ...query.params, additionalProperties: false });
    compiled.set(query, validate);
  }
  return validate;
}
