/**
 * A token issued for a connector address is good at that address alone. The connector refuses every other token;
 * the product's own verifier must refuse this one on its other routes, with `connector.isConnectorAudience`. Through
 * the Fastify adapter, with an ordinary route of the product's own guarded by a small verifier.
 */

import Fastify, { type FastifyInstance } from "fastify";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Connector } from "../src/index.js";
import { registerConnector } from "../src/fastify.js";
import { HERE, ISSUER, NORTH, SOUTH, options, pathOf, startIssuer, type Issuer } from "./harness.js";

const PRODUCT = "the-product";

let issuer: Issuer;
let app: FastifyInstance;
let connector: Connector;

/** What the product's own routes accept: a token for the product, or for the product beside another resource. */
const PRODUCT_AUDIENCES = [PRODUCT, "https://api.aannemer-x.example/v1/other"];

beforeAll(async () => {
  issuer = await startIssuer();
  app = Fastify();
  connector = registerConnector(app, options(issuer));
  const keys = createRemoteJWKSet(new URL(issuer.url));

  // A route of the product's own, behind its own verifier. With `refuseConnectorTokens` it is the verifier this block
  // asks a product to write; without it, the verifier of a product that did not read the README.
  const guarded = (url: string, refuseConnectorTokens: boolean) =>
    app.get(url, async (request, reply) => {
      const header = request.headers.authorization ?? "";
      try {
        const { payload } = await jwtVerify(header.replace(/^Bearer /, ""), keys, { issuer: ISSUER, audience: PRODUCT_AUDIENCES });
        if (refuseConnectorTokens && connector.isConnectorAudience(payload.aud)) throw new Error("issued for a connector");
      } catch {
        return reply.code(401).send({ error: "unauthenticated" });
      }
      return { projects: ["p-1"] };
    });
  guarded("/v1/projects", true);
  guarded("/v1/unguarded", false);
  await app.ready();
});
afterAll(async () => {
  await app?.close();
  await issuer?.close();
});

const projects = (url: string, token: string) =>
  app.inject({ method: "GET", url, headers: { host: HERE, authorization: `Bearer ${token}` } });
const atAddress = async (token: string) =>
  (await app.inject({ method: "POST", url: pathOf(NORTH), headers: { host: HERE, authorization: `Bearer ${token}` }, payload: { jsonrpc: "2.0", id: 1, method: "tools/list" } })).statusCode;

describe("a connector token is refused on the product's other routes", () => {
  it("is refused on the product's route, and admitted at the address it was issued for", async () => {
    const token = await issuer.forAddress(NORTH);
    expect((await projects("/v1/projects", token)).statusCode).toBe(401);
    expect(await atAddress(token)).toBe(200);
    // And the product's own token is good on the product's route, and refused at the address.
    const own = await issuer.sign({}, { aud: PRODUCT });
    expect((await projects("/v1/projects", own)).statusCode).toBe(200);
    expect(await atAddress(own)).toBe(401);
  });

  it("is refused on the product's route when it names the address beside an audience the route takes, which the address refuses too", async () => {
    const both = await issuer.sign({}, { aud: [PRODUCT, NORTH.url] });
    expect((await projects("/v1/projects", both)).statusCode).toBe(401);
    expect(await atAddress(both)).toBe(401);
    const twoAddresses = await issuer.sign({}, { aud: [NORTH.url, SOUTH.url] });
    expect((await projects("/v1/projects", twoAddresses)).statusCode).toBe(401);
  });

  it("is admitted by a route whose verifier does not ask, which is why the product's verifier must", async () => {
    const both = await issuer.sign({}, { aud: [PRODUCT, NORTH.url] });
    expect((await projects("/v1/unguarded", both)).statusCode).toBe(200);
  });

  it("is refused on the product's route for every address of the connector, and not for a token that is not a connector's", async () => {
    for (const address of connector.addresses)
      expect((await projects("/v1/projects", await issuer.sign({}, { aud: [PRODUCT, address.url] }))).statusCode, address.url).toBe(401);
    expect((await projects("/v1/projects", await issuer.sign({}, { aud: [PRODUCT, "https://api.aannemer-x.example/v1/other"] }))).statusCode).toBe(200);
  });
});
