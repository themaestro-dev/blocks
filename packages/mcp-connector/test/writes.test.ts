/**
 * What a tool that changes something is given and refused. Carries over the cases of the connector's first
 * home's writes test that belong to the connector and not to the product's tools: the list of writes and what
 * each says it is, the channel and the client given to every tool that runs, a call that names either refused,
 * what stays off the list, and a token for one address writing nowhere else. What a product's own writes do with
 * the channel and the client (its events, its seats, its rebuild) is the product's to test.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ANN,
  CLAUDE,
  HERE,
  NORTH,
  OFFERED,
  SECOND,
  SOUTH,
  TOOLS,
  pathOf,
  runs,
  startIssuer,
  startWorld,
  type Issuer,
  type World,
} from "./harness.js";

let issuer: Issuer;
let world: World;
beforeAll(async () => {
  issuer = await startIssuer();
  world = await startWorld(issuer);
});
afterAll(async () => {
  await world?.stop();
  await issuer?.close();
});
beforeEach(() => {
  runs.length = 0;
});

const WRITES = TOOLS.filter((t) => t.annotations.readOnlyHint !== true).map((t) => t.name);

describe("AC-4 · the writes on the list", () => {
  it("lists the writes, each with a title and readOnlyHint false or destructiveHint, and the reads as before", async () => {
    const list = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH));
    const tools = list.body.result!.tools!;
    expect(tools.map((t) => t.name)).toEqual(OFFERED);
    const writes = tools.filter((t) => t.annotations?.readOnlyHint !== true);
    expect(writes.map((t) => t.name)).toEqual(WRITES);
    expect(WRITES).toEqual(["add_note", "rename_project", "remove_project"]);
    for (const tool of writes) expect(tool.title, tool.name).toBeTruthy();
    expect(tools.filter((t) => t.annotations?.readOnlyHint === true)).toHaveLength(tools.length - WRITES.length);
    // A write that is not destructive says so, and the destructive one says that.
    expect(writes.map((t) => [t.name, t.annotations?.readOnlyHint, t.annotations?.destructiveHint])).toEqual([
      ["add_note", false, false],
      ["rename_project", false, false],
      ["remove_project", undefined, true],
    ]);
  });
});

describe("AC-4 · a call through the connector is the person's, with the channel and the client", () => {
  it("gives every tool that runs the person, channel `mcp-connector` and the client from the token", async () => {
    const as = await issuer.forAddress(NORTH);
    for (const name of OFFERED) expect((await world.tool(NORTH, name, { project: "p-1" }, as)).ok, name).toBe(true);
    expect(runs.map((r) => r.name)).toEqual(OFFERED);
    for (const call of runs) {
      expect(call.channel, call.name).toBe("mcp-connector");
      expect(call.client, call.name).toBe(CLAUDE);
      expect(call.person.id, call.name).toBe(ANN.prn);
      expect(call.arguments, call.name).toEqual({ project: "p-1" });
    }
  });

  it("records the client the token names, not one the address names first", async () => {
    await world.tool(SOUTH, "add_note", {}, await issuer.forAddress(SOUTH, { azp: SECOND }));
    expect(runs.map((r) => r.client)).toEqual([SECOND]);
  });
});

describe("AC-4 · a call that names the channel or the client is refused", () => {
  it("is refused for each tool, and nothing runs", async () => {
    const as = await issuer.forAddress(NORTH);
    for (const name of OFFERED) {
      for (const extra of [{ channel: "mcp" }, { channel: "mcp-connector" }, { client: "someone-else" }]) {
        const reply = await world.tool(NORTH, name, { project: "p-1", ...extra }, as);
        expect(reply.ok, `${name} ${JSON.stringify(extra)}`).toBe(false);
        expect(reply.text, name).toMatch(/is how a call reached the product/);
      }
    }
    expect(runs).toEqual([]);
  });

  it("is refused for a key that is there and holds nothing, which a JSON text cannot say but a caller of the core can", async () => {
    const connector = world.connector;
    const as = await issuer.forAddress(NORTH);
    for (const args of [{ channel: undefined }, { client: null }, Object.assign(Object.create(null) as object, { client: "x" })]) {
      const reply = await connector.handle({
        method: "POST",
        path: pathOf(NORTH),
        headers: { host: HERE, authorization: `Bearer ${as}` },
        body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_note", arguments: args } },
      });
      expect(JSON.stringify(reply.body), JSON.stringify(args)).toMatch(/is how a call reached the product/);
    }
    expect(runs).toEqual([]);
  });

  it("lets a call whose arguments are not an object through to the tool, which validates its own", async () => {
    const reply = await world.rpc(NORTH, "tools/call", { name: "search", arguments: "query" }, await issuer.forAddress(NORTH));
    expect(reply.body.result?.isError).toBeUndefined();
    expect(runs[0]!.arguments).toBe("query");
  });
});

describe("AC-4 · what stays off the list", () => {
  const NEVER = [
    "decide",
    "confirm_facets",
    "save_field",
    "record_acceptance",
    "discard_draft",
    "set_page_visibility",
    "set_resource_visibility",
    "attach",
  ];

  it("is refused as not offered to a person who holds every seat, and nothing runs", async () => {
    const as = await issuer.forAddress(NORTH, { roles: ["author", "reviewer", "decider", "workspace_admin"] });
    for (const name of NEVER) {
      const reply = await world.tool(NORTH, name, {}, as);
      expect(reply.ok, name).toBe(false);
      expect(reply.text, name).toMatch(new RegExp(`The connector does not offer \`${name}\``));
    }
    expect(runs).toEqual([]);
  });
});

describe("AC-1 · a token for one address writes nowhere else", () => {
  it("is refused at another address and nothing runs, and the other address's token is refused here", async () => {
    const mine = await issuer.forAddress(NORTH);
    const write = { name: "add_note", arguments: { body: "Nowhere." } };
    const elsewhere = await world.rpc(SOUTH, "tools/call", write, mine);
    expect(elsewhere.status).toBe(401);
    const theirs = await issuer.forAddress(SOUTH);
    expect((await world.rpc(NORTH, "tools/call", write, theirs)).status).toBe(401);
    // A token that is not for either address, as the product's own is, writes at neither.
    const ordinary = await issuer.sign({});
    expect((await world.rpc(NORTH, "tools/call", write, ordinary)).status).toBe(401);
    expect((await world.rpc(SOUTH, "tools/call", write, ordinary)).status).toBe(401);
    expect(runs).toEqual([]);
  });
});
