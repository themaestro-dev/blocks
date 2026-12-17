/**
 * Which host a request arrived on, as the connector reads it: the gateway's request context where there is
 * one, the `Host` header where there is none, and never a header a caller sets to say so. The unit cases, and
 * the same rule through the real routes.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { arrivedAtAddress, gatewayArrivedHost, hostHeaderArrivedHost, type ConnectorAddress } from "../src/index.js";
import {
  CLAUDE,
  ELSEWHERE,
  HERE,
  NORTH,
  challenge,
  metadataPathOf,
  pathOf,
  startIssuer,
  startWorld,
  type Issuer,
  type World,
} from "./harness.js";

const address: ConnectorAddress = { url: "https://app.aannemer-x.example/v1/sites/noord/connector", clients: [CLAUDE] };
const local: ConnectorAddress = { url: "http://localhost:8020/v1/sites/noord/connector", clients: [CLAUDE] };
const context = (domainName: unknown) => JSON.stringify({ accountId: "1", domainName, http: { method: "POST" } });
const arrivedHost = (headers: Record<string, string | string[] | undefined>) => gatewayArrivedHost({ headers });
const arrivedAt = (headers: Record<string, string | string[] | undefined>, to: ConnectorAddress) =>
  arrivedAtAddress(arrivedHost(headers), to);

describe("gatewayArrivedHost", () => {
  it("reads the domain name of the gateway's request context, lowercased", () => {
    expect(arrivedHost({ "x-amzn-request-context": context("App.Aannemer-X.Example") })).toEqual({
      source: "request-context",
      host: "app.aannemer-x.example",
    });
  });

  it("prefers the request context to the Host header and to every header a caller can set", () => {
    expect(
      arrivedHost({
        host: "app.aannemer-x.example",
        "x-forwarded-host": "app.aannemer-x.example",
        forwarded: "host=app.aannemer-x.example",
        "x-amzn-request-context": context("abc.execute-api.eu-central-1.amazonaws.com"),
      }),
    ).toEqual({ source: "request-context", host: "abc.execute-api.eu-central-1.amazonaws.com" });
  });

  it("reads the Host header where there is no request context, and nothing else", () => {
    expect(arrivedHost({ host: "localhost:8020", "x-forwarded-host": "app.aannemer-x.example" })).toEqual({
      source: "host-header",
      host: "localhost:8020",
    });
    expect(arrivedHost({ "x-forwarded-host": "app.aannemer-x.example" })).toEqual({ source: "host-header" });
  });

  it("yields no host from a request context it cannot read, and does not fall back to Host", () => {
    for (const bad of ["", "not json", "null", "[]", context(undefined), context(""), context(7)]) {
      expect(arrivedHost({ host: "app.aannemer-x.example", "x-amzn-request-context": bad }), bad).toEqual({
        source: "request-context",
      });
    }
  });

  it("reads the first of a header sent twice", () => {
    expect(arrivedHost({ "x-amzn-request-context": [context("app.aannemer-x.example"), context("other.example")] }).host).toBe(
      "app.aannemer-x.example",
    );
  });
});

describe("hostHeaderArrivedHost", () => {
  it("reads the Host header and nothing else: not the request context, X-Forwarded-Host or Forwarded", () => {
    expect(
      hostHeaderArrivedHost({
        headers: {
          host: "10.0.0.5:8080",
          "x-amzn-request-context": context("app.aannemer-x.example"),
          "x-forwarded-host": "app.aannemer-x.example",
          forwarded: "host=app.aannemer-x.example",
        },
      }),
    ).toEqual({ source: "host-header", host: "10.0.0.5:8080" });
    expect(hostHeaderArrivedHost({ headers: { "x-forwarded-host": "app.aannemer-x.example" } })).toEqual({ source: "host-header" });
    expect(hostHeaderArrivedHost({ headers: { host: ["app.aannemer-x.example", "other.example"] } }).host).toBe("app.aannemer-x.example");
    expect(hostHeaderArrivedHost({ headers: { host: "" } })).toEqual({ source: "host-header" });
  });

  it("matches the address by its host, with a default port left out", () => {
    const at = (host: string) => arrivedAtAddress(hostHeaderArrivedHost({ headers: { host } }), address);
    expect(at("app.aannemer-x.example")).toBe(true);
    expect(at("app.aannemer-x.example:443")).toBe(true);
    expect(at("10.0.0.5:8080")).toBe(false);
  });
});

describe("arrivedAtAddress", () => {
  it("matches the host name of the address, by the gateway's domain name or by Host", () => {
    expect(arrivedAt({ "x-amzn-request-context": context("app.aannemer-x.example") }, address)).toBe(true);
    expect(arrivedAt({ host: "app.aannemer-x.example" }, address)).toBe(true);
    expect(arrivedAt({ host: "APP.aannemer-x.example" }, address)).toBe(true);
    expect(arrivedAt({ host: "app.aannemer-x.example:443" }, address)).toBe(true);
  });

  it("refuses any other host, a sub- or super-domain, another port, and a missing one", () => {
    for (const host of [
      "functions.aannemer-x.example",
      "x.app.aannemer-x.example",
      "aannemer-x.example",
      "app.aannemer-x.example:8443",
      "app.aannemer-x.example.evil",
    ]) {
      expect(arrivedAt({ host }, address), host).toBe(false);
    }
    expect(arrivedAt({ "x-amzn-request-context": context("functions.aannemer-x.example") }, address)).toBe(false);
    expect(arrivedAt({}, address)).toBe(false);
    expect(arrivedAt({ host: "not a host" }, address)).toBe(false);
  });

  it("refuses a Host that is more than a host and a port, whatever a URL parser would read from it", () => {
    for (const host of [
      "app.aannemer-x.example/x",
      "app.aannemer-x.example?x",
      "app.aannemer-x.example#x",
      "evil.example@app.aannemer-x.example",
      "app.aannemer-x.example\\x",
    ]) {
      expect(arrivedAt({ host }, address), host).toBe(false);
    }
  });

  it("keeps the port of an address that has one, for a Host header", () => {
    expect(arrivedAt({ host: "localhost:8020" }, local)).toBe(true);
    expect(arrivedAt({ host: "localhost:8021" }, local)).toBe(false);
    expect(arrivedAt({ host: "localhost" }, local)).toBe(false);
  });
});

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

const NO_CONNECTOR = "This address has no connector.";

interface Arrival {
  /** The `Host` header; the default is the address's own host. */
  host?: string;
  headers?: Record<string, string>;
  token?: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  url?: string;
}

async function arrive(a: Arrival) {
  const response = await world.app.inject({
    method: a.method ?? "POST",
    url: a.url ?? pathOf(NORTH),
    headers: {
      host: a.host ?? HERE,
      ...(a.token ? { authorization: `Bearer ${a.token}` } : {}),
      ...a.headers,
    },
    ...((a.method ?? "POST") === "POST" ? { payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } } : {}),
  });
  return {
    status: response.statusCode,
    headers: response.headers,
    body: response.body ? (JSON.parse(response.body) as Record<string, unknown>) : {},
  };
}

/** What API Gateway's request context carries, as the Lambda Web Adapter hands it on, for a domain. */
const gateway = (domainName: string) =>
  JSON.stringify({ accountId: "123456789012", apiId: "abc123", domainName, http: { method: "POST" } });

describe("AC-3 · on any other host the address and its metadata are a 404, before a token is read", () => {
  it("refuses a valid token for the address, another token, a broken one and none, on the Host header", async () => {
    const valid = await issuer.forAddress(NORTH);
    const other = await issuer.sign({});
    const expired = await issuer.sign({}, { aud: NORTH.url, expires: Math.floor(Date.now() / 1000) - 60 });
    for (const token of [valid, other, expired, "not.a.jwt", undefined]) {
      const reply = await arrive({ host: ELSEWHERE, ...(token ? { token } : {}) });
      expect(reply.status, String(token).slice(0, 12)).toBe(404);
      expect(reply.body).toEqual({ error: "not_found", message: NO_CONNECTOR });
      expect(reply.headers["www-authenticate"]).toBeUndefined();
    }
  });

  it("does not verify the token: the key set is not asked for on another host", async () => {
    // A connector of its own, whose issuer has not been asked for its keys yet: a verification would ask.
    const quiet = await startIssuer();
    const cold = await startWorld(quiet);
    try {
      const token = await quiet.forAddress(NORTH);
      for (let i = 0; i < 2; i++) {
        const reply = await cold.rpc(NORTH, "tools/list", {}, token, ELSEWHERE);
        expect(reply.status).toBe(404);
      }
      expect(quiet.fetches()).toBe(0);
      expect((await cold.rpc(NORTH, "tools/list", {}, token)).status).toBe(200);
      expect(quiet.fetches()).toBe(1);
    } finally {
      await cold.stop();
      await quiet.close();
    }
  });

  it("refuses the protected-resource metadata, on any method, as it does an address it does not know", async () => {
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      const reply = await arrive({ host: ELSEWHERE, method, url: metadataPathOf(NORTH) });
      expect(reply.status, method).toBe(404);
      expect(reply.body, method).not.toHaveProperty("resource");
    }
    const get = await arrive({ host: ELSEWHERE, method: "GET", url: metadataPathOf(NORTH) });
    expect(get.body).toEqual({ error: "not_found", message: NO_CONNECTOR });
    // The other methods on the address have no route on any host, and the same is true here.
    for (const method of ["GET", "PUT", "DELETE"] as const) {
      expect((await arrive({ host: ELSEWHERE, method })).status, method).toBe(404);
      expect((await arrive({ host: HERE, method })).status, method).toBe(404);
    }
  });

  it("refuses a host that only contains, extends or has another port than the address's", async () => {
    for (const host of [`x.${HERE}`, `${HERE}.evil.test`, `${HERE}:8443`, "aannemer-x.example"]) {
      expect((await arrive({ host })).status, host).toBe(404);
      expect((await arrive({ host, method: "GET", url: metadataPathOf(NORTH) })).status, host).toBe(404);
    }
  });
});

describe("AC-3 · on the address's host everything is as it was", () => {
  it("challenges with 401 and where the sign-in is published, with no token and with a bad one", async () => {
    for (const token of [undefined, "not.a.jwt", await issuer.sign({})]) {
      const reply = await arrive({ host: HERE, ...(token ? { token } : {}) });
      expect(reply.status).toBe(401);
      expect(reply.headers["www-authenticate"]).toBe(challenge(NORTH));
    }
  });

  it("admits the token issued for the address, and publishes the metadata", async () => {
    const reply = await arrive({ host: HERE, token: await issuer.forAddress(NORTH) });
    expect(reply.status).toBe(200);
    expect(JSON.stringify(reply.body)).toContain("list_projects");

    const document = await arrive({ host: HERE, method: "GET", url: metadataPathOf(NORTH) });
    expect(document.status).toBe(200);
    expect(document.body).toMatchObject({ resource: NORTH.url, authorization_servers: ["https://id.aannemer-x.example"] });
  });

  it("takes the host in any case and with its default port", async () => {
    for (const host of ["APP.aannemer-x.example", `${HERE}:443`]) {
      expect((await arrive({ host })).status, host).toBe(401);
    }
  });
});

describe("AC-3 · the host is the gateway's, not a header a caller sets", () => {
  it("stays a 404 on another host whatever X-Forwarded-Host and Forwarded say", async () => {
    const valid = await issuer.forAddress(NORTH);
    const forged: Array<Record<string, string>> = [
      { "x-forwarded-host": HERE },
      { forwarded: `host=${HERE};proto=https` },
      { "x-forwarded-host": HERE, forwarded: `for=1.2.3.4;host=${HERE}`, "x-forwarded-proto": "https" },
    ];
    for (const headers of forged) {
      for (const token of [valid, undefined]) {
        const reply = await arrive({ host: ELSEWHERE, headers, ...(token ? { token } : {}) });
        expect(reply.status, JSON.stringify(headers)).toBe(404);
      }
      expect((await arrive({ host: ELSEWHERE, headers, method: "GET", url: metadataPathOf(NORTH) })).status).toBe(404);
    }
  });

  it("reads the domain name of the gateway's request context where there is one, and not Host", async () => {
    const valid = await issuer.forAddress(NORTH);
    // The gateway answered for the other domain; a caller's Host and forwarded headers say otherwise.
    const forged = {
      host: HERE,
      headers: {
        "x-amzn-request-context": gateway("abc123.execute-api.eu-central-1.amazonaws.com"),
        "x-forwarded-host": HERE,
        forwarded: `host=${HERE}`,
      },
    };
    expect((await arrive({ ...forged, token: valid })).status).toBe(404);
    expect((await arrive({ ...forged, method: "GET", url: metadataPathOf(NORTH) })).status).toBe(404);

    // The gateway answered for the address's own domain: Host, whatever it says, is not read.
    const ours = { host: ELSEWHERE, headers: { "x-amzn-request-context": gateway(HERE) } };
    expect((await arrive(ours)).status).toBe(401);
    expect((await arrive({ ...ours, token: valid })).status).toBe(200);
    expect((await arrive({ ...ours, method: "GET", url: metadataPathOf(NORTH) })).status).toBe(200);
  });

  it("refuses a request context it cannot read, whatever Host says", async () => {
    for (const context of ["not json", "null", JSON.stringify({ domainName: 7 }), JSON.stringify({ http: {} })]) {
      const reply = await arrive({ host: HERE, headers: { "x-amzn-request-context": context } });
      expect(reply.status, context).toBe(404);
    }
  });

  it("takes another way of knowing the host as an option, and the address's own host stays the rule", async () => {
    // A platform that reports the host in a header of its own, which only that platform sets.
    const custom = await startWorld(issuer, {
      arrivedHost: (request) => ({ source: "request-context", host: String(request.headers["x-platform-host"] ?? "") }),
    });
    try {
      const token = await issuer.forAddress(NORTH);
      const send = (platformHost: string) =>
        custom.app.inject({
          method: "POST",
          url: pathOf(NORTH),
          headers: { host: HERE, "x-platform-host": platformHost, authorization: `Bearer ${token}` },
          payload: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        });
      expect((await send(HERE)).statusCode).toBe(200);
      expect((await send(ELSEWHERE)).statusCode).toBe(404);
    } finally {
      await custom.stop();
    }
  });
});

describe("AC-3 · an address that moves is only a different option, and no other route changes with the host", () => {
  it("answers on the new host and no longer on the old when the address is given another host", async () => {
    const moved = await startWorld(issuer, {
      addresses: [{ ...NORTH, url: `https://${ELSEWHERE}/v1/sites/noord/connector` }],
    });
    try {
      const token = await issuer.sign({}, { aud: `https://${ELSEWHERE}/v1/sites/noord/connector` });
      const send = (host: string, as?: string) => moved.rpc(NORTH, "tools/list", {}, as, host);
      expect((await send(ELSEWHERE, token)).status).toBe(200);
      expect((await send(HERE, token)).status).toBe(404);
      // A token for the old address is refused at the new one.
      expect((await send(ELSEWHERE, await issuer.forAddress(NORTH))).status).toBe(401);
    } finally {
      await moved.stop();
    }
  });

  it("tells two addresses on one path apart by their hosts", async () => {
    const twin = { url: `https://${ELSEWHERE}/v1/sites/noord/connector`, clients: [CLAUDE], key: "noord-b" };
    const both = await startWorld(issuer, { addresses: [NORTH, twin] });
    try {
      for (const [host, address] of [[HERE, NORTH], [ELSEWHERE, twin]] as const) {
        const reply = await both.rpc(NORTH, "tools/list", {}, undefined, host);
        expect(reply.status, host).toBe(401);
        expect(reply.headers["www-authenticate"], host).toContain(`https://${new URL(address.url).host}/`);
      }
    } finally {
      await both.stop();
    }
  });

  it("leaves the product's own routes to the product, whatever the host", async () => {
    for (const host of [HERE, ELSEWHERE, "anything.example"]) {
      const root = await arrive({ host, method: "GET", url: "/.well-known/oauth-protected-resource" });
      expect(root.status, host).toBe(200);
      expect(root.body, host).toMatchObject({ resource: "https://api.aannemer-x.example/v1/mcp" });
      expect((await arrive({ host, url: "/v1/mcp", token: await issuer.sign({}) })).status, host).toBe(200);
      expect((await arrive({ host, method: "GET", url: "/health" })).status, host).toBe(200);
    }
  });
});
