/** The Fastify adapter: what it adds to the core, and what it leaves alone. */

import Fastify from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerConnector } from "../src/fastify.js";
import { HERE, NORTH, SOUTH, adapterOptions, pathOf, metadataPathOf, startIssuer, type Issuer } from "./harness.js";

let issuer: Issuer;
beforeAll(async () => {
  issuer = await startIssuer();
});
afterAll(() => issuer.close());

const mount = async (log?: (e: unknown) => void) => {
  const app = Fastify();
  const connector = registerConnector(app, { ...adapterOptions(issuer), ...(log ? { log } : {}) });
  await app.ready();
  return { app, connector };
};

describe("the Fastify adapter", () => {
  it("returns the connector it mounted, with its addresses", async () => {
    const { app, connector } = await mount();
    expect(connector.addresses.map((a) => a.url)).toEqual([NORTH.url, SOUTH.url]);
    await app.close();
  });

  it("mounts a route for each address and its metadata, and for nothing else", async () => {
    const { app } = await mount();
    const routes = app.printRoutes({ commonPrefix: false });
    for (const path of [pathOf(NORTH), pathOf(SOUTH), metadataPathOf(NORTH), metadataPathOf(SOUTH)])
      expect(routes, path).toContain(path.split("/").at(-1)!);
    expect((await app.inject({ method: "GET", url: "/", headers: { host: HERE } })).statusCode).toBe(404);
    await app.close();
  });

  it("defaults the host to the gateway's request context, and `Host` only where there is none", async () => {
    const { app } = await mount();
    const send = (headers: Record<string, string>) =>
      app.inject({ method: "GET", url: metadataPathOf(NORTH), headers });
    expect((await send({ host: HERE })).statusCode).toBe(200);
    expect((await send({ host: "elsewhere.example" })).statusCode).toBe(404);
    expect(
      (await send({ host: "elsewhere.example", "x-amzn-request-context": JSON.stringify({ domainName: HERE }) })).statusCode,
    ).toBe(200);
    expect(
      (await send({ host: HERE, "x-amzn-request-context": JSON.stringify({ domainName: "elsewhere.example" }) })).statusCode,
    ).toBe(404);
    expect((await send({ host: "elsewhere.example", "x-forwarded-host": HERE })).statusCode).toBe(404);
    await app.close();
  });

  it("ignores a query string on the address, as Fastify's routing does", async () => {
    const { app } = await mount();
    const reply = await app.inject({ method: "GET", url: `${metadataPathOf(NORTH)}?x=1`, headers: { host: HERE } });
    expect(reply.statusCode).toBe(200);
    await app.close();
  });

  it("answers 202 with no body to the initialized notification", async () => {
    const { app } = await mount();
    const reply = await app.inject({
      method: "POST",
      url: pathOf(NORTH),
      headers: { host: HERE, authorization: `Bearer ${await issuer.forAddress(NORTH)}` },
      payload: { jsonrpc: "2.0", method: "notifications/initialized" },
    });
    expect(reply.statusCode).toBe(202);
    expect(reply.body).toBe("");
    await app.close();
  });

  it("logs through the request's own logger unless a logger is given, and through the one given if it is", async () => {
    const lines: unknown[] = [];
    const { app } = await mount((entry) => lines.push(entry));
    await app.inject({ method: "POST", url: pathOf(NORTH), headers: { host: HERE }, payload: { jsonrpc: "2.0", id: 1, method: "initialize" } });
    expect(lines.some((l) => (l as { msg?: string }).msg === "connector refused: unauthenticated")).toBe(true);
    await app.close();

    const own = Fastify({ logger: { level: "info", stream: { write: (line: string) => lines.push(JSON.parse(line)) } } });
    registerConnector(own, adapterOptions(issuer));
    await own.ready();
    lines.length = 0;
    await own.inject({ method: "POST", url: pathOf(NORTH), headers: { host: HERE }, payload: { jsonrpc: "2.0", id: 1, method: "initialize" } });
    expect(lines.some((l) => (l as { msg?: string }).msg === "connector refused: unauthenticated")).toBe(true);
    await own.close();
  });
});
