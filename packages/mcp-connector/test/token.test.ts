/**
 * What a token must be, and what the connector must be given to check it: an issuer that can be compared, a date a
 * token expires on, and a signing algorithm that is not a shared secret or no signature at all.
 */

import { SignJWT, UnsecuredJWT, generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createConnector } from "../src/index.js";
import { ANN, CLAUDE, HERE, ISSUER, NORTH, challenge, options, request, startIssuer, type Issuer } from "./harness.js";

let issuer: Issuer;
beforeAll(async () => {
  issuer = await startIssuer();
});
afterAll(() => issuer.close());

const claims = { azp: CLAUDE, ...ANN };
const secret = new TextEncoder().encode("a-shared-secret-of-at-least-32-bytes!!");
const reaches = async (connector: ReturnType<typeof createConnector>, token: string) =>
  (await connector.handle(request(NORTH, { token }))).status;

describe("the issuer is required", () => {
  const mount = (issuerValue: unknown) => createConnector({ ...options(issuer), issuer: issuerValue as string });

  it("throws unless the issuer is a non-empty https URL, so a token's `iss` is always compared", () => {
    for (const value of [undefined, null, "", 7, "not a url", "http://id.aannemer-x.example", "ftp://id.aannemer-x.example", "id.aannemer-x.example"])
      expect(() => mount(value), String(value)).toThrow(/issuer/);
  });

  it("allows http for a local issuer, for a test, and for nothing else", () => {
    for (const value of ["http://localhost:8080", "http://127.0.0.1:9000", "http://[::1]:9000"])
      expect(() => mount(value), value).not.toThrow();
    expect(() => mount("http://localhost.aannemer-x.example")).toThrow(/not an https URL/);
  });

  it("is never compared away: a token signed by the issuer's keys with another `iss` is a 401, and the metadata names the issuer", async () => {
    const connector = createConnector(options(issuer));
    const other = await issuer.sign({}, { aud: NORTH.url, iss: "https://id.elsewhere.example" });
    expect(await reaches(connector, other)).toBe(401);
    const document = await connector.handle({ method: "GET", path: `/.well-known/oauth-protected-resource${new URL(NORTH.url).pathname}`, headers: { host: HERE } });
    expect(document.body).toMatchObject({ authorization_servers: [ISSUER] });
  });
});

describe("a token must expire", () => {
  it("is a 401 for a token with no `exp`, and a 200 for the same token with one", async () => {
    const pair = await generateKeyPair("RS256");
    const connector = createConnector({ ...options(issuer), jwks: async () => pair.publicKey });
    const sign = (withExp: boolean) => {
      const jwt = new SignJWT({ ...claims }).setProtectedHeader({ alg: "RS256" }).setIssuer(ISSUER).setAudience(NORTH.url).setIssuedAt();
      return (withExp ? jwt.setExpirationTime("5m") : jwt).sign(pair.privateKey);
    };
    expect(await reaches(connector, await sign(false))).toBe(401);
    const reply = await connector.handle(request(NORTH, { token: await sign(false) }));
    expect(reply.headers["www-authenticate"]).toBe(challenge(NORTH));
    expect(JSON.stringify(reply.body)).toMatch(/exp/);
    expect(await reaches(connector, await sign(true))).toBe(200);
  });
});

describe("the signing algorithms", () => {
  it("refuses `none` and every HS* at creation, and an empty list", () => {
    for (const algorithms of [["none"], ["NONE"], ["HS256"], ["RS256", "HS384"], ["hs512"], [], [7 as never]])
      expect(() => createConnector({ ...options(issuer), algorithms }), JSON.stringify(algorithms)).toThrow(/algorithms/);
    expect(() => createConnector({ ...options(issuer), algorithms: ["RS256", "ES256", "EdDSA", "PS256"] })).not.toThrow();
  });

  it("admits RS256 by default and with the algorithm named, and refuses it when only another is named", async () => {
    const token = await issuer.forAddress(NORTH);
    expect(await reaches(createConnector(options(issuer)), token)).toBe(200);
    expect(await reaches(createConnector({ ...options(issuer), algorithms: ["RS256"] }), token)).toBe(200);
    expect(await reaches(createConnector({ ...options(issuer), algorithms: ["ES256"] }), token)).toBe(401);
  });

  it("admits ES256 and EdDSA tokens by default", async () => {
    for (const alg of ["ES256", "EdDSA"]) {
      const pair = await generateKeyPair(alg);
      const connector = createConnector({ ...options(issuer), jwks: async () => pair.publicKey });
      const token = await new SignJWT({ ...claims }).setProtectedHeader({ alg }).setIssuer(ISSUER).setAudience(NORTH.url).setExpirationTime("5m").sign(pair.privateKey);
      expect(await reaches(connector, token), alg).toBe(200);
    }
  });

  it("is a 401 for HS256 even when the key resolver returns a secret that would verify it", async () => {
    const connector = createConnector({ ...options(issuer), jwks: async () => secret });
    const hs = await new SignJWT({ ...claims }).setProtectedHeader({ alg: "HS256" }).setIssuer(ISSUER).setAudience(NORTH.url).setExpirationTime("5m").sign(secret);
    expect(await reaches(connector, hs)).toBe(401);
  });

  it("is a 401 for an unsigned token, `alg: none`, even when the resolver returns a key", async () => {
    const pair = await generateKeyPair("RS256");
    const connector = createConnector({ ...options(issuer), jwks: async () => pair.publicKey });
    const unsecured = new UnsecuredJWT({ ...claims }).setIssuer(ISSUER).setAudience(NORTH.url).setExpirationTime("5m").encode();
    expect(await reaches(connector, unsecured)).toBe(401);
  });
});

describe("the options the connector cannot run without", () => {
  const without = (key: string) => {
    const given = { ...options(issuer) } as Record<string, unknown>;
    delete given[key];
    return given as never;
  };

  it("throws at creation, and not on every request, for an `arrivedHost` that is not a function", () => {
    expect(() => createConnector(without("arrivedHost"))).toThrow(/`arrivedHost` is required.*gatewayArrivedHost.*hostHeaderArrivedHost/);
    expect(() => createConnector({ ...options(issuer), arrivedHost: "Host" as never })).toThrow(/`arrivedHost` is required/);
  });

  it("throws at creation for no admission, no keys, and addresses or tools that are not lists", () => {
    expect(() => createConnector(without("admit"))).toThrow(/`admit` is required/);
    expect(() => createConnector(without("jwks"))).toThrow(/`jwks`/);
    expect(() => createConnector({ ...options(issuer), jwks: "" })).toThrow(/`jwks`/);
    expect(() => createConnector(without("addresses"))).toThrow(/lists/);
    expect(() => createConnector(without("tools"))).toThrow(/lists/);
  });
});
