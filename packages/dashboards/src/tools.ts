import type { Catalogue } from "./catalogue.js";
import { KIND_RULES, PANEL_KINDS, type Dashboard } from "./definition.js";
import { dashboardSchema } from "./schema.js";
import type { DashboardStore } from "./store.js";
import { formatFaults, validateDashboard } from "./validate.js";

/**
 * What a tool is given, as `@themaestro/mcp-connector`'s `ToolCall` gives it, declared here so the package depends
 * on nothing of the connector at run time. A product without the connector calls `run` itself with the same object.
 */
export interface ToolCall<Context> {
  name?: string;
  /** The person the call is for. The connector's `Person` has more; these two are what a save records. */
  person: { id: string; displayName: string };
  /** What the product's admission made of the person. It goes to the store, and to nothing else. */
  context: Context;
  channel: string;
  client: string;
  /** The call's arguments, as the assistant sent them. */
  arguments: unknown;
}

/** A tool in the shape `@themaestro/mcp-connector` takes: the connector's `ConnectorTool`, structurally. */
export interface DashboardTool<Context> {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean };
  run(call: ToolCall<Context>): Promise<Record<string, unknown>>;
}

const kindsGuide = PANEL_KINDS.map((kind) => {
  const rule = KIND_RULES[kind];
  const roles = Object.entries(rule.roles)
    .map(([role, r]) => `${role}${r.required ? "" : "?"}`)
    .join(", ");
  return `${kind} (${rule.draws}; encode: ${roles})`;
}).join("; ");

/** The definition's schema as a part of the tool's own: without the `$schema` of a document of its own. */
const definitionSchema = Object.fromEntries(Object.entries(dashboardSchema).filter(([key]) => key !== "$schema"));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Reads a call's arguments: an object that holds no key the tool does not name. */
function argumentsOf(call: { arguments: unknown }, tool: string, allowed: readonly string[]): Record<string, unknown> {
  const given = call.arguments ?? {};
  if (!isObject(given)) throw new Error(`${tool} takes its arguments as an object.`);
  for (const key of Object.keys(given))
    if (!allowed.includes(key))
      throw new Error(`${tool} has no argument "${key}".${allowed.length ? ` It takes ${allowed.map((a) => `"${a}"`).join(", ")}.` : " It takes none."}`);
  return given;
}

function positiveInteger(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
    throw new Error(`"${name}" is a whole number of 1 or more.`);
  return value;
}

/**
 * The four tools of a product's dashboards, in the shape the connector takes: `list_dashboard_queries`,
 * `list_dashboards`, `read_dashboard` and `save_dashboard`. An assistant composes a dashboard from what the
 * catalogue offers and saves it as a new version over the revision it read.
 *
 * No tool runs a query and none returns a row: the person reads the figures in the product. No tool deletes: an
 * earlier version saved again undoes a save. Every call reaches the store with its own context, and the package
 * keeps no state.
 */
export function dashboardTools<Context>(options: {
  catalogue: Catalogue;
  store: DashboardStore<Context>;
}): DashboardTool<Context>[] {
  const { catalogue, store } = options;

  const listQueries: DashboardTool<Context> = {
    name: "list_dashboard_queries",
    title: "List the queries a dashboard can draw",
    description:
      "Lists the queries this product offers a dashboard to draw: for each, its name, what it is, the parameters it takes (a JSON Schema), its columns (key, title, type time, category, number or boolean, and a number's unit) and the kinds of panel it may be drawn as. Read this before composing or changing a dashboard: a panel names one of these queries and draws only its columns. It gives no figures; the person sees those in the product.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(call) {
      argumentsOf(call, "list_dashboard_queries", []);
      return {
        queries: structuredClone(
          catalogue.queries.map((q) => ({
            name: q.name,
            title: q.title,
            description: q.description,
            params: q.params,
            columns: q.columns.map(({ key, title, type, unit }) => ({ key, title, type, ...(unit !== undefined ? { unit } : {}) })),
            kinds: q.kinds ?? PANEL_KINDS,
          })),
        ),
      };
    },
  };

  const listDashboards: DashboardTool<Context> = {
    name: "list_dashboards",
    title: "List the dashboards you can see",
    description:
      "Lists the dashboards this person may see: for each, its id, title, current revision, when and by whom it was last saved, and how many panels it has. Use read_dashboard to read one.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(call) {
      argumentsOf(call, "list_dashboards", []);
      return { dashboards: await store.list(call.context) };
    },
  };

  const read: DashboardTool<Context> = {
    name: "read_dashboard",
    title: "Read a dashboard's definition",
    description:
      "Reads one dashboard's definition, at its current version or at an earlier `version`, with the dashboard's current `revision`. To change a dashboard, read it, change the definition, and save it over the revision you read. It gives the definition only, never a figure.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The dashboard's id, as list_dashboards gives it." },
        version: { type: "integer", minimum: 1, description: "An earlier version to read. Leave out for the current one." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run(call) {
      const args = argumentsOf(call, "read_dashboard", ["id", "version"]);
      if (typeof args["id"] !== "string" || args["id"] === "") throw new Error(`read_dashboard needs "id", the dashboard's id.`);
      const version = positiveInteger(args["version"], "version");
      const stored = await store.get(call.context, args["id"], version);
      return { ...stored };
    },
  };

  const save: DashboardTool<Context> = {
    name: "save_dashboard",
    title: "Save a dashboard as a new version",
    description:
      `Validates a dashboard's definition against the product's queries and saves it as a new version; earlier versions are kept, and saving an earlier version again undoes a save. A definition is data only: it names queries and the columns to draw, and never carries figures, code, markup or any key the schema does not name. For a dashboard that exists, give the \`revision\` you read with read_dashboard; if someone saved since, the save is refused with the current revision and nothing is stored. For a new dashboard, give none. If the definition has faults, nothing is saved and every fault is listed with its path. Kinds and the columns each draws (a name ending in ? is optional): ${kindsGuide}. Panels sit on a grid 12 columns wide and do not overlap.`,
    inputSchema: {
      type: "object",
      properties: {
        definition: definitionSchema,
        revision: { type: "integer", minimum: 1, description: "The revision you read. Leave out for a new dashboard." },
      },
      required: ["definition"],
      additionalProperties: false,
    },
    annotations: { destructiveHint: false },
    async run(call) {
      const args = argumentsOf(call, "save_dashboard", ["definition", "revision"]);
      if (!isObject(args["definition"]))
        throw new Error(`save_dashboard needs "definition", the dashboard's definition as an object.`);
      const revision = positiveInteger(args["revision"], "revision");
      const validation = validateDashboard(args["definition"], catalogue);
      if (!validation.ok)
        throw new Error(
          `The dashboard was not saved: its definition has ${validation.faults.length} ${validation.faults.length === 1 ? "fault" : "faults"}. Fix ${validation.faults.length === 1 ? "it" : "them"} and save again.\n${formatFaults(validation.faults)}`,
        );
      const { person, channel, client } = call;
      return {
        ...(await store.save(call.context, structuredClone(args["definition"]) as unknown as Dashboard, {
          ...(revision !== undefined ? { revision } : {}),
          by: { person: { id: person.id, displayName: person.displayName }, channel, client },
        })),
      };
    },
  };

  return [listQueries, listDashboards, read, save];
}
