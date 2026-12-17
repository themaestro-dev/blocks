/**
 * AC-7 · the core takes a request and returns a response, and imports no web framework; the Fastify adapter is
 * another entry point of the same package. The core is exercised here with no framework in between.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LogEntry } from "../src/index.js";
import { HERE, NORTH, OFFERED, SOUTH, metadataPathOf, options, pathOf, request, startIssuer, createConnector, type Issuer } from "./harness.js";

const src = join(import.meta.dirname, "..", "src");
const sources = readdirSync(src).filter((f) => f.endsWith(".ts"));
const importsOf = (file: string) =>
  [...readFileSync(join(src, file), "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);

describe("AC-7 · the core imports no web framework", () => {
  it("imports from a relative module, `jose` and Node's own, and nothing else, in every file but the adapter", () => {
    expect(sources).toContain("fastify.ts");
    for (const file of sources.filter((f) => f !== "fastify.ts")) {
      for (const specifier of importsOf(file))
        expect(specifier, `${file} imports ${specifier}`).toMatch(/^(\.\/|jose$|node:)/);
    }
  });

  it("is the adapter alone that imports `fastify`, as a type, and only the core's own modules besides", () => {
    const adapter = importsOf("fastify.ts");
    expect(adapter).toContain("fastify");
    expect(readFileSync(join(src, "fastify.ts"), "utf8")).toMatch(/import type \{[^}]*\} from "fastify"/);
    expect(adapter.filter((s) => !s.startsWith("./") && s !== "fastify")).toEqual([]);
  });

  it("names `fastify` as an optional peer dependency, on a separate entry point", () => {
    const manifest = JSON.parse(readFileSync(join(src, "..", "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      peerDependencies: Record<string, string>;
      peerDependenciesMeta: Record<string, { optional?: boolean }>;
      exports: Record<string, unknown>;
    };
    expect(Object.keys(manifest.dependencies)).toEqual(["jose"]);
    expect(manifest.peerDependencies).toHaveProperty("fastify");
    expect(manifest.peerDependenciesMeta["fastify"]?.optional).toBe(true);
    expect(Object.keys(manifest.exports)).toEqual([".", "./fastify"]);
  });
});

describe("AC-7 · a request in, a response out", () => {
  let issuer: Issuer;
  const logged: LogEntry[] = [];
  let handle: (r: ReturnType<typeof request>) => ReturnType<ReturnType<typeof createConnector>["handle"]>;
  beforeAll(async () => {
    issuer = await startIssuer();
    const connector = createConnector({ ...options(issuer), log: (entry) => logged.push(entry) });
    handle = (r) => connector.handle(r);
  });
  afterAll(() => issuer.close());

  it("answers a request with a status, headers and a body", async () => {
    const reply = await handle(request(NORTH));
    expect(reply).toEqual({
      status: 401,
      headers: { "www-authenticate": `Bearer resource_metadata="https://${HERE}${metadataPathOf(NORTH)}"` },
      body: { error: "unauthenticated", message: "This endpoint needs a bearer token." },
    });
    const document = await handle({ method: "GET", path: metadataPathOf(SOUTH), headers: { host: HERE } });
    expect(document.status).toBe(200);
    expect(document.body).toMatchObject({ resource: SOUTH.url });
  });

  it("takes header names in any case, and a header sent twice by its first value", async () => {
    const token = await issuer.forAddress(NORTH);
    const mixed = await handle({
      ...request(NORTH),
      headers: { Host: HERE, Authorization: `Bearer ${token}` },
    });
    expect(mixed.status).toBe(200);
    const twice = await handle({ ...request(NORTH), headers: { host: [HERE, "other.example"], authorization: [`Bearer ${token}`, "x"] } });
    expect(twice.status).toBe(200);
  });

  it("refuses a bearer scheme in another form, and a path that is not exactly the address's", async () => {
    const token = await issuer.forAddress(NORTH);
    for (const authorization of [token, `bearer ${token}`, `Basic ${token}`, "Bearer"]) {
      const reply = await handle({ ...request(NORTH), headers: { host: HERE, authorization } });
      expect(reply.status, authorization.slice(0, 8)).toBe(401);
    }
    for (const path of [`${pathOf(NORTH)}/`, pathOf(NORTH).toUpperCase(), `${pathOf(NORTH)}?x=1`, `/x${pathOf(NORTH)}`, "/"]) {
      expect((await handle({ ...request(NORTH), path })).status, path).toBe(404);
    }
  });

  it("answers an unknown method and path with the 404 it gives a host that is not the address's", async () => {
    const none = await handle({ method: "POST", path: "/anything", headers: { host: HERE } });
    const elsewhere = await handle({ ...request(NORTH), headers: { host: "elsewhere.example" } });
    expect(none).toEqual(elsewhere);
    expect(none.status).toBe(404);
  });

  it("logs a refusal with its reason and the client, and never the token", async () => {
    logged.length = 0;
    const wrongClient = await issuer.forAddress(NORTH, { azp: "aannemer-x-console" });
    const refused = await handle(request(NORTH, { token: wrongClient }));
    expect(refused.status).toBe(403);
    const bad = await issuer.sign({}, { aud: NORTH.url, expires: Math.floor(Date.now() / 1000) - 60 });
    await handle(request(NORTH, { token: bad }));
    const refusals = logged.filter((e) => e.level === "warn");
    expect(refusals).toHaveLength(2);
    expect(refusals[0]).toMatchObject({ msg: "connector refused: forbidden", client: "aannemer-x-console" });
    expect(String(refusals[0]!["reason"])).toMatch(/does not admit/);
    expect(refusals[1]).toMatchObject({ msg: "connector refused: unauthenticated" });
    for (const token of [wrongClient, bad]) expect(JSON.stringify(logged)).not.toContain(token);
    // Nor any part of one: the signature segment is what makes a token one.
    expect(JSON.stringify(logged)).not.toContain(wrongClient.split(".")[2]);
  });

  it("logs the host it read for a request on an address, and the answer it gave", async () => {
    logged.length = 0;
    await handle(request(NORTH));
    await handle({ ...request(NORTH), headers: { host: "elsewhere.example" } });
    const hosts = logged.filter((e) => e.msg === "connector host");
    expect(hosts.map((e) => [e["source"], e["arrived"], e["here"]])).toEqual([
      ["host-header", HERE, true],
      ["host-header", "elsewhere.example", false],
    ]);
  });

  it("lists, as the core, the tools the product named", async () => {
    const token = await issuer.forAddress(NORTH);
    const reply = await handle(request(NORTH, { token }));
    const tools = (reply.body as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.map((t) => t.name)).toEqual(OFFERED);
  });
});
