import { KIND_RULES, LIMITS, PANEL_KINDS, type EncodeRole, type PanelKind, type RoleRule } from "./definition.js";

type Schema = Record<string, unknown>;

/** A text of one line: plain, no control character, a length in characters. */
const plainText = (min: number, max: number): Schema => ({
  type: "string",
  minLength: min,
  maxLength: max,
  pattern: "^[^\\p{Cc}\\u2028\\u2029]*$",
});

function roleSchema(rule: RoleRule): Schema {
  return rule.many
    ? { type: "array", items: { type: "string", minLength: 1 }, minItems: rule.min, maxItems: rule.max, description: rule.draws }
    : { type: "string", minLength: 1, description: rule.draws };
}

function encodeSchema(kind: PanelKind): Schema {
  const roles = Object.entries(KIND_RULES[kind].roles) as [EncodeRole, RoleRule][];
  return {
    type: "object",
    properties: Object.fromEntries(roles.map(([role, rule]) => [role, roleSchema(rule)])),
    required: roles.filter(([, rule]) => rule.required).map(([role]) => role),
    additionalProperties: false,
  };
}

const layoutSchema: Schema = {
  type: "object",
  properties: {
    x: { type: "integer", minimum: 0, maximum: LIMITS.gridColumns - 1 },
    y: { type: "integer", minimum: 0 },
    w: { type: "integer", minimum: 1, maximum: LIMITS.gridColumns },
    h: { type: "integer", minimum: 1 },
  },
  required: ["x", "y", "w", "h"],
  additionalProperties: false,
  description: `A place on a grid ${LIMITS.gridColumns} columns wide: x and y from the top left, w and h in cells. x + w is at most ${LIMITS.gridColumns}. Panels do not overlap.`,
};

const panelSchema: Schema = {
  type: "object",
  properties: {
    id: { type: "string", pattern: LIMITS.idPattern, description: "Unique in the dashboard." },
    title: plainText(1, LIMITS.titleMax),
    note: plainText(1, LIMITS.noteMax),
    kind: { enum: [...PANEL_KINDS] },
    query: {
      type: "object",
      properties: {
        name: { type: "string", pattern: LIMITS.queryNamePattern, description: "A query of the product's catalogue." },
        params: {
          type: "object",
          additionalProperties: { type: ["string", "number", "boolean"] },
          description: "The parameters the query's own schema allows.",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
    encode: { type: "object", description: "Which of the query's columns the kind draws; the roles are the kind's own." },
    layout: layoutSchema,
  },
  required: ["id", "title", "kind", "query", "encode", "layout"],
  additionalProperties: false,
  allOf: PANEL_KINDS.map((kind) => ({
    if: { properties: { kind: { const: kind } }, required: ["kind"] },
    then: { properties: { encode: encodeSchema(kind) } },
  })),
};

/**
 * The definition's JSON Schema (draft 2020-12), `additionalProperties: false` at every level. It states the shape;
 * `validateDashboard` states the rest, which needs the catalogue (the queries, their parameters and their columns),
 * the uniqueness of ids and the places that do not overlap.
 */
export const dashboardSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "dashboard/1",
  type: "object",
  properties: {
    schema: { const: "dashboard/1" },
    id: { type: "string", pattern: LIMITS.idPattern },
    title: plainText(1, LIMITS.titleMax),
    description: plainText(1, LIMITS.descriptionMax),
    panels: { type: "array", items: panelSchema, minItems: LIMITS.panelsMin, maxItems: LIMITS.panelsMax },
  },
  required: ["schema", "id", "title", "panels"],
  additionalProperties: false,
};
