import {
  dashboardTools,
  memoryStore,
  resolveDashboard,
  type Dashboard,
  type DashboardTool,
  type ResolvedDashboard,
} from "@themaestro/dashboards";
import { catalogue, type Context } from "./catalogue.js";
import { example } from "./dashboard.js";

export const context: Context = { company: "acme" };
const person = { id: "person-1", displayName: "Ann Example" };

/**
 * What an assistant does, in the order it does it: asks which queries there are, saves the dashboard through the
 * tool, lists the dashboards, reads this one back; and then the product resolves what was read, in the reader's own
 * context. Nothing here is the example's alone: it is what `@themaestro/dashboards` is for.
 */
export async function saveAndResolve(definition: Dashboard = example): Promise<{
  tools: DashboardTool<Context>[];
  queries: unknown;
  saved: unknown;
  listed: unknown;
  read: { id: string; version: number; revision: number; definition: Dashboard };
  resolved: ResolvedDashboard;
}> {
  const store = memoryStore<Context>({ scope: (c) => c.company, now: () => new Date("2026-12-22T09:00:00.000Z") });
  const tools = dashboardTools({ catalogue, store });
  const call = (name: string, args: unknown) => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error(`There is no tool ${name}.`);
    return tool.run({ name, person, context, channel: "example", client: "example-assistant", arguments: args });
  };

  const queries = await call("list_dashboard_queries", {});
  const saved = await call("save_dashboard", { definition });
  const listed = await call("list_dashboards", {});
  const read = (await call("read_dashboard", { id: definition.id })) as unknown as { id: string; version: number; revision: number; definition: Dashboard };
  const resolved = await resolveDashboard(read.definition, catalogue, context);
  return { tools, queries, saved, listed, read, resolved };
}
