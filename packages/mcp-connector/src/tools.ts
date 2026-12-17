import type { ConnectorTool } from "./types.js";

/**
 * Throws, naming the tool, for a tool that says neither that it only reads nor that it may be destructive (or
 * says both), has no title, or repeats a name. The choice is made when the tool is written, never by default.
 */
export function checkTools<Context>(tools: readonly ConnectorTool<Context>[]): Map<string, ConnectorTool<Context>> {
  const byName = new Map<string, ConnectorTool<Context>>();
  for (const tool of tools) {
    const name = JSON.stringify(tool.name);
    if (typeof tool.name !== "string" || tool.name === "") throw new Error(`A tool of the connector has no name.`);
    const { readOnlyHint, destructiveHint } = tool.annotations ?? {};
    if (typeof readOnlyHint !== "boolean" && typeof destructiveHint !== "boolean")
      throw new Error(
        `The tool ${name} says neither readOnlyHint nor destructiveHint, and a connector lists only tools that say which they are.`,
      );
    if (readOnlyHint === true && destructiveHint === true)
      throw new Error(`The tool ${name} says it only reads and that it is destructive.`);
    if (typeof tool.title !== "string" || tool.title === "") throw new Error(`The tool ${name} has no title.`);
    if (byName.has(tool.name)) throw new Error(`The tool ${name} is given twice.`);
    byName.set(tool.name, tool);
  }
  return byName;
}

/** One entry of `tools/list`: a title and the hints the tool gave. */
export function listing<Context>(tool: ConnectorTool<Context>) {
  const { readOnlyHint, destructiveHint } = tool.annotations;
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: {
      title: tool.title,
      ...(typeof readOnlyHint === "boolean" ? { readOnlyHint } : {}),
      ...(typeof destructiveHint === "boolean" ? { destructiveHint } : {}),
    },
  };
}
