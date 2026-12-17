/**
 * A connector's address through the real routes and the real verifier. Carries over the cases of the connector's
 * first home (an `mcp-connector` integration test), rewritten against the package: tokens are signed with a key
 * the test serves as a JWKS, so the audience, the client and the principal's kind are read from a token as an
 * issuer's are.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ANN,
  BO,
  BRIDGE,
  CLAUDE,
  HERE,
  ISSUER,
  NORTH,
  OFFERED,
  SECOND,
  SOUTH,
  TOOLS,
  challenge,
  metadataPathOf,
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

const get = (url: string, host = HERE) => world.app.inject({ method: "GET", url, headers: { host } });

describe("AC-1 · the address challenges with 401", () => {
  it("answers 401 with where its sign-in is published to a request with no token, whatever it asks", async () => {
    for (const method of ["initialize", "tools/list", "tools/call", "notifications/initialized"]) {
      const reply = await world.rpc(NORTH, method);
      expect(reply.status, method).toBe(401);
      expect(reply.headers["www-authenticate"], method).toBe(challenge(NORTH));
      expect(reply.body.result, method).toBeUndefined();
    }
  });

  it("answers 401, not a tool error in a 200, to a token that fails verification", async () => {
    const expired = await issuer.sign({}, { aud: NORTH.url, expires: Math.floor(Date.now() / 1000) - 60 });
    for (const bad of [expired, "not.a.jwt"]) {
      for (const method of ["initialize", "tools/list"]) {
        const reply = await world.rpc(NORTH, method, {}, bad);
        expect(reply.status).toBe(401);
        expect(reply.headers["www-authenticate"]).toBe(challenge(NORTH));
      }
      const called = await world.rpc(NORTH, "tools/call", { name: "list_projects", arguments: {} }, bad);
      expect(called.status).toBe(401);
      expect(called.body.result).toBeUndefined();
    }
    expect(runs).toEqual([]);
  });

  it("answers 401 to a token signed by another issuer, and to one that names another", async () => {
    const other = await startIssuer();
    try {
      const foreign = await other.forAddress(NORTH);
      expect((await world.rpc(NORTH, "tools/list", {}, foreign)).status).toBe(401);
      // Same keys, another `iss`: the issuer is compared, not only the signature.
      const named = await issuer.sign({}, { aud: NORTH.url, iss: "https://id.elsewhere.example" });
      expect((await world.rpc(NORTH, "tools/list", {}, named)).status).toBe(401);
    } finally {
      await other.close();
    }
  });

  it("answers 401 to a token with no subject, no `prn`, or a `prn` that is not a principal id", async () => {
    for (const claims of [{ sub: undefined }, { prn: undefined }, { prn: "ann" }]) {
      const reply = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH, claims as never));
      expect(reply.status, JSON.stringify(claims)).toBe(401);
    }
  });
});

describe("AC-1 · its metadata", () => {
  it("is published for the address: the resource, the issuer alone, bearer by header", async () => {
    const reply = await get(metadataPathOf(NORTH));
    expect(reply.statusCode).toBe(200);
    expect(JSON.parse(reply.body)).toEqual({
      resource: NORTH.url,
      authorization_servers: [ISSUER],
      bearer_methods_supported: ["header"],
    });
    // The challenge names that same document.
    expect((await world.rpc(NORTH, "initialize")).headers["www-authenticate"]).toContain(
      `https://${HERE}${metadataPathOf(NORTH)}"`,
    );
  });

  it("is a 404 for an address the connector was not given, as is the address, with and without a token", async () => {
    const none = { url: `https://${HERE}/v1/sites/west/connector`, clients: [CLAUDE] };
    expect((await get(metadataPathOf(none))).statusCode).toBe(404);
    // The address itself, before any token is read.
    expect((await world.rpc(none, "initialize")).status).toBe(404);
    expect((await world.rpc(none, "initialize", {}, await issuer.forAddress(NORTH))).status).toBe(404);
  });

  it("leaves the product's own root document, and every route that is not an address, as they were", async () => {
    const root = await get("/.well-known/oauth-protected-resource");
    expect(JSON.parse(root.body)).toEqual({ resource: BRIDGE });
    // Nothing is published for an address beside the connector's own paths.
    expect((await get("/.well-known/oauth-protected-resource/v1/sites/noord")).statusCode).toBe(404);
  });
});

describe("AC-3 · a token issued for the address, to an admitted client, to a person the product admits", () => {
  it("answers initialize, tools/list and tools/call as stateless Streamable HTTP", async () => {
    const as = await issuer.forAddress(NORTH);

    const init = await world.rpc(NORTH, "initialize", {}, as);
    expect(init.status).toBe(200);
    expect(init.body.result?.protocolVersion).toBe("2025-06-18");
    expect(init.body.result?.capabilities).toEqual({ tools: {} });

    expect((await world.rpc(NORTH, "notifications/initialized", {}, as)).status).toBe(202);

    const list = await world.rpc(NORTH, "tools/list", {}, as);
    expect(list.status).toBe(200);
    expect(list.body.result?.tools?.length).toBeGreaterThan(0);

    const called = await world.rpc(NORTH, "tools/call", { name: "list_projects", arguments: {} }, as);
    expect(called.status).toBe(200);
    expect(called.body.result?.isError).toBeUndefined();
    expect(called.body.result?.content?.[0]?.type).toBe("text");
    expect(called.body.result?.structuredContent).toMatchObject({ ok: true, tool: "list_projects" });
  });

  it("answers an unknown method as a protocol error", async () => {
    const reply = await world.rpc(NORTH, "resources/list", {}, await issuer.forAddress(NORTH));
    expect(reply.status).toBe(200);
    expect(reply.body.error).toMatchObject({ code: -32601 });
  });

  it("admits each client an address names, and no other", async () => {
    const second = await issuer.forAddress(SOUTH, { azp: SECOND });
    expect((await world.rpc(SOUTH, "tools/list", {}, second)).status).toBe(200);
    // That client is not one the north address names.
    const notThere = await issuer.forAddress(NORTH, { azp: SECOND });
    expect((await world.rpc(NORTH, "tools/list", {}, notThere)).status).toBe(403);
  });
});

describe("AC-1 · a token that fails any one of them", () => {
  it("is a 401 for the audience: the product's own, another resource, or nothing of the connector's", async () => {
    for (const aud of ["the-product", BRIDGE, "https://elsewhere.example.test"]) {
      const reply = await world.rpc(NORTH, "tools/list", {}, await issuer.sign({}, { aud }));
      expect(reply.status, aud).toBe(401);
      expect(reply.headers["www-authenticate"]).toBe(challenge(NORTH));
    }
    // The address beside another audience is not "issued for it alone".
    const two = await issuer.sign({}, { aud: [NORTH.url, "the-product"] });
    expect((await world.rpc(NORTH, "tools/list", {}, two)).status).toBe(401);
    const twoOfOurs = await issuer.sign({}, { aud: [NORTH.url, SOUTH.url] });
    expect((await world.rpc(NORTH, "tools/list", {}, twoOfOurs)).status).toBe(401);
  });

  it("is a 403 naming the client that is not admitted, or that is not named at all", async () => {
    const wrong = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH, { azp: "aannemer-x-console" }));
    expect(wrong.status).toBe(403);
    expect(wrong.body.message).toMatch(/does not admit tokens issued to the client `aannemer-x-console`/);

    const missing = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH, { azp: undefined }));
    expect(missing.status).toBe(403);
    expect(missing.body.message).toMatch(/names no client/);
    expect(runs).toEqual([]);
  });

  it("is a 403 for an agent's or a workload's principal", async () => {
    for (const prn of ["prn-a-agent0000001", "prn-w-workload0001"]) {
      const reply = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH, { sub: "agent-subject", prn }));
      expect(reply.status, prn).toBe(403);
      expect(reply.body.message).toMatch(/for a person's own token/);
    }
  });

  it("is a 401 for a principal whose declared kind contradicts its id, and a 403 for a client-credentials grant", async () => {
    const contradicts = await issuer.forAddress(NORTH, { principal_kind: "agent" });
    expect((await world.rpc(NORTH, "tools/list", {}, contradicts)).status).toBe(401);
    const grant = await issuer.forAddress(NORTH, { gty: "client_credentials" });
    expect((await world.rpc(NORTH, "tools/list", {}, grant)).status).toBe(403);
  });

  it("is a 403, naming what is missing, for a person the product's own admission refuses", async () => {
    // Bo is a member of the south site and not of the north.
    const reply = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH, BO));
    expect(reply.status).toBe(403);
    expect(reply.body.message).toMatch(/is not a member of noord/);
    expect((await world.rpc(SOUTH, "tools/list", {}, await issuer.forAddress(SOUTH, BO))).status).toBe(200);
    expect(runs).toEqual([]);
  });

  it("is a 500, and never a tool run, when the product's admission fails for another reason", async () => {
    const broken = await startWorld(issuer, {
      admit() {
        throw new Error("the member table is unreachable at db.internal");
      },
    });
    try {
      const reply = await broken.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH));
      expect(reply.status).toBe(500);
      expect(JSON.stringify(reply.body)).not.toContain("db.internal");
    } finally {
      await broken.stop();
    }
  });
});

describe("AC-1 · a token issued for one address is good at that address alone", () => {
  it("is refused at a second address, though the same person is a member there", async () => {
    const as = await issuer.forAddress(NORTH);
    expect((await world.rpc(NORTH, "tools/list", {}, as)).status).toBe(200);
    const elsewhere = await world.rpc(SOUTH, "tools/list", {}, as);
    expect(elsewhere.status).toBe(401);
    expect(elsewhere.headers["www-authenticate"]).toBe(challenge(SOUTH));
    const called = await world.rpc(SOUTH, "tools/call", { name: "list_projects", arguments: {} }, as);
    expect(called.status).toBe(401);
    expect(runs).toEqual([]);
  });

  it("is recognised as a connector's by the product's own verifier, which refuses it on every route that is not an address", async () => {
    const connector = world.connector;
    expect(connector.isConnectorAudience(NORTH.url)).toBe(true);
    expect(connector.isConnectorAudience([SOUTH.url])).toBe(true);
    // Beside another audience it is still a connector's: the other audience must not admit it elsewhere.
    expect(connector.isConnectorAudience(["the-product", NORTH.url])).toBe(true);
    expect(connector.isConnectorAudience("the-product")).toBe(false);
    expect(connector.isConnectorAudience([BRIDGE])).toBe(false);
    expect(connector.isConnectorAudience(undefined)).toBe(false);
    expect(connector.isConnectorAudience([])).toBe(false);
  });
});

describe("AC-4 · what the connector lists", () => {
  it("is exactly the tools the product named, each with a title and the hint that says what it is", async () => {
    const list = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH));
    const tools = list.body.result?.tools ?? [];
    expect(tools.map((t) => t.name)).toEqual(OFFERED);
    for (const tool of tools) {
      const given = TOOLS.find((t) => t.name === tool.name)!;
      expect(tool.title, tool.name).toBe(given.title);
      expect(tool.annotations?.title, tool.name).toBe(given.title);
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(given.annotations.readOnlyHint);
      expect(tool.annotations?.destructiveHint, tool.name).toBe(given.annotations.destructiveHint);
    }
  });

  it("gives the description and the input schema as the product wrote them", async () => {
    const list = await world.rpc(NORTH, "tools/list", {}, await issuer.forAddress(NORTH));
    const tool = (list.body.result?.tools ?? []).find((t) => t.name === "add_note") as unknown as { description: string; inputSchema: unknown };
    expect(tool.description).toBe("Adds a note to a project.");
    expect(tool.inputSchema).toEqual({ type: "object", properties: {}, additionalProperties: true });
  });

  it("gives the name and the instructions of the product, per address, and names no assistant", async () => {
    const north = await world.rpc(NORTH, "initialize", {}, await issuer.forAddress(NORTH));
    expect(north.body.result?.serverInfo).toEqual({ name: "aannemer-x-sites", version: "0.1.0" });
    expect(north.body.result?.instructions).toMatch(/site noord/);
    const south = await world.rpc(SOUTH, "initialize", {}, await issuer.forAddress(SOUTH));
    expect(south.body.result?.instructions).toMatch(/site zuid/);
    expect(JSON.stringify(north.body)).not.toMatch(/claude|chatgpt|maestro/i);
  });
});

describe("AC-4 · a tool that is not on the product's list", () => {
  it("is refused as not offered before anything runs, whatever the token says", async () => {
    const as = await issuer.forAddress(NORTH, { roles: ["author", "reviewer", "workspace_admin"] });
    for (const name of ["decide", "run_evaluations", "discard_draft", "nope", "", "__proto__", "constructor", "toString"]) {
      const reply = await world.rpc(NORTH, "tools/call", { name, arguments: {} }, as);
      expect(reply.status, name).toBe(200);
      expect(reply.body.result?.isError, name).toBe(true);
      expect(reply.body.result?.content?.[0]?.text, name).toMatch(/The connector does not offer `/);
    }
    expect(runs).toEqual([]);
  });

  it("says what it does offer, so the assistant can go on", async () => {
    const reply = await world.rpc(NORTH, "tools/call", { name: "nope", arguments: {} }, await issuer.forAddress(NORTH));
    expect(reply.body.result?.content?.[0]?.text).toContain(OFFERED.join(", "));
  });

  it("runs a tool that is on it, as the person", async () => {
    const as = await issuer.forAddress(NORTH);
    const listed = await world.tool(NORTH, "list_projects", {}, as);
    expect(listed.ok).toBe(true);
    const searched = await world.tool(NORTH, "search", { query: "x" }, as);
    expect(searched.ok).toBe(true);
    expect(runs.map((r) => r.name)).toEqual(["list_projects", "search"]);
    expect(runs[1]!.arguments).toEqual({ query: "x" });
  });
});

describe("AC-4 · what a tool that runs is given", () => {
  it("is the person, what the product's admission made of them, the address, the channel and the client from the token", async () => {
    await world.tool(NORTH, "add_note", { body: "x" }, await issuer.forAddress(NORTH, { name: "Ann de Vries" }));
    expect(runs).toHaveLength(1);
    const call = runs[0]!;
    expect(call.channel).toBe("mcp-connector");
    expect(call.client).toBe(CLAUDE);
    expect(call.person).toMatchObject({ id: ANN.prn, subject: ANN.sub, displayName: "Ann de Vries", named: true });
    expect(call.context).toEqual({ member: ANN.prn });
    expect(call.address).toBe(NORTH);
    expect(call.name).toBe("add_note");
  });

  it("falls back to the email, then the subject, for a name, and says the name is not the token's", async () => {
    await world.tool(NORTH, "search", {}, await issuer.forAddress(NORTH, { email: "ann@aannemer-x.example" }));
    await world.tool(NORTH, "search", {}, await issuer.forAddress(NORTH));
    expect(runs.map((r) => [r.person.displayName, r.person.named])).toEqual([
      ["ann@aannemer-x.example", false],
      [ANN.sub, false],
    ]);
  });

  it("is the client the token names, not one the address names first", async () => {
    await world.tool(SOUTH, "add_note", {}, await issuer.forAddress(SOUTH, { azp: SECOND }));
    expect(runs[0]!.client).toBe(SECOND);
  });

  it("is not given a seat from the token's claims: the product's admission is the only authority", async () => {
    await world.tool(NORTH, "add_note", {}, await issuer.forAddress(NORTH, { roles: ["workspace_admin"] }));
    expect(runs[0]!.context).toEqual({ member: ANN.prn });
  });

  it("returns a tool's content blocks as they are, and a thrown error as a result with isError", async () => {
    const as = await issuer.forAddress(NORTH);
    const photo = await world.rpc(NORTH, "tools/call", { name: "photo", arguments: {} }, as);
    expect(photo.body.result).toEqual({
      content: [{ type: "image", data: "AA==", mimeType: "image/png" }],
      structuredContent: { shown: true },
    });
    const failing = await startWorld(issuer, {
      tools: [{ ...TOOLS[0]!, run: () => { throw new Error("That project does not exist."); } }],
    });
    try {
      const reply = await failing.rpc(NORTH, "tools/call", { name: "list_projects", arguments: {} }, as);
      expect(reply.status).toBe(200);
      expect(reply.body.result).toEqual({ content: [{ type: "text", text: "That project does not exist." }], isError: true });
    } finally {
      await failing.stop();
    }
  });

  it("answers a message that is no JSON-RPC at all as a protocol error, never a 500", async () => {
    const reply = await world.app.inject({
      method: "POST",
      url: pathOf(NORTH),
      headers: { host: HERE, authorization: `Bearer ${await issuer.forAddress(NORTH)}`, "content-type": "application/json" },
      payload: "null",
    });
    expect(reply.statusCode).toBe(200);
    expect(JSON.parse(reply.body).error.code).toBe(-32601);
  });
});
