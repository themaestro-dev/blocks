/**
 * What the connector takes at mount: the addresses, the tools and what a product must say. The cases of the
 * first home's configuration parsing (the connectors' JSON text), rewritten against the options.
 */

import { describe, expect, it } from "vitest";
import { createConnector, type ConnectorAddress, type ConnectorTool } from "../src/index.js";
import { CLAUDE, ISSUER, TOOLS, options, startIssuer, type Issuer } from "./harness.js";

const address = "https://app.aannemer-x.example/v1/sites/noord/connector";
const issuer = { url: "http://127.0.0.1:1/jwks.json" } as Issuer;
const mount = (addresses: ConnectorAddress[]) => createConnector({ ...options(issuer), addresses });
const one = (url: string, clients: string[] = [CLAUDE]): ConnectorAddress => ({ url, clients });

describe("the addresses a connector is given", () => {
  it("names no connector where it is given no address: it answers nothing", async () => {
    const connector = mount([]);
    expect(connector.addresses).toEqual([]);
    const reply = await connector.handle({ method: "POST", path: "/v1/sites/noord/connector", headers: { host: "app.aannemer-x.example" } });
    expect(reply.status).toBe(404);
  });

  it("reads, per address, its url and the clients it admits", () => {
    const connector = mount([{ url: address, clients: [CLAUDE], key: "noord" }]);
    expect(connector.addresses).toEqual([{ url: address, clients: [CLAUDE], key: "noord" }]);
  });

  it("refuses an address that is not in canonical form, however it is spelled", () => {
    const spellings = [
      `${address}?`,
      `${address}#`,
      `${address}/`,
      "https://App.Aannemer-X.example/v1/sites/noord/connector",
      "HTTPS://app.aannemer-x.example/v1/sites/noord/connector",
      "https://app.aannemer-x.example:443/v1/sites/noord/connector",
      "https://u:p@app.aannemer-x.example/v1/sites/noord/connector",
      "https://app.aannemer-x.example/v1/sites/./noord/connector",
      "https://app.aannemer-x.example/v1/sites/noord/../noord/connector",
      "https://app.aannemer-x.example",
      "https://app.aannemer-x.example/",
      `${address}?x=1`,
    ];
    for (const url of spellings) expect(() => mount([one(url)]), url).toThrow(/canonical form/);
    // A port that is not the scheme's default is canonical, and kept.
    const port = "https://app.aannemer-x.example:8443/v1/sites/noord/connector";
    expect(mount([one(port)]).addresses[0]?.url).toBe(port);
    expect(mount([one("http://localhost:8020/v1/sites/noord/connector")]).addresses).toHaveLength(1);
  });

  it("refuses what is not an http(s) URL at all", () => {
    for (const url of ["not a url", "ftp://app.aannemer-x.example/connector", "mailto:a@aannemer-x.example", ""]) {
      expect(() => mount([one(url)]), url).toThrow(/is not (a URL|an http\(s\) URL)/);
    }
  });

  it("refuses an address with no client, and one with an empty client id", () => {
    expect(() => mount([one(address, [])])).toThrow(/names no client/);
    expect(() => mount([one(address, [""])])).toThrow(/names no client/);
  });

  it("refuses the same address twice", () => {
    expect(() => mount([one(address), one(address, ["aannemer-x-second-assistant"])])).toThrow(/given twice/);
  });
});

describe("AC-5 · the tools a connector is given", () => {
  const tool = (annotations: ConnectorTool["annotations"], name = "reverse_everything"): ConnectorTool => ({
    ...TOOLS[0]!,
    name,
    annotations,
  });
  const mountTools = (tools: ConnectorTool[]) => createConnector({ ...options(issuer), tools: tools as ConnectorTool<never>[] });

  it("throws, naming the tool, for a tool that says neither read-only nor destructive", () => {
    expect(() => mountTools([TOOLS[0]!, tool({})])).toThrow(/reverse_everything/);
    expect(() => mountTools([tool({})])).toThrow(/neither readOnlyHint nor destructiveHint/);
    expect(() => mountTools([tool({ readOnlyHint: undefined } as never)])).toThrow(/reverse_everything/);
    expect(() => mountTools([{ ...tool({}), annotations: undefined as never }])).toThrow(/reverse_everything/);
  });

  it("is created when each says which it is, including a write that is not destructive", () => {
    expect(() => mountTools([tool({ readOnlyHint: true }, "a"), tool({ readOnlyHint: false, destructiveHint: false }, "b"), tool({ destructiveHint: true }, "c")])).not.toThrow();
  });

  it("throws for a tool that says it only reads and that it is destructive", () => {
    expect(() => mountTools([tool({ readOnlyHint: true, destructiveHint: true })])).toThrow(/reverse_everything/);
  });

  it("throws for a tool with no title, no name, or a name given twice", () => {
    expect(() => mountTools([{ ...tool({ readOnlyHint: true }), title: "" }])).toThrow(/reverse_everything.*no title/);
    expect(() => mountTools([{ ...tool({ readOnlyHint: true }), name: "" }])).toThrow(/no name/);
    expect(() => mountTools([tool({ readOnlyHint: true }), tool({ readOnlyHint: true })])).toThrow(/given twice/);
  });

  it("is created with no tool at all, and lists none", async () => {
    const issuerServer = await startIssuer();
    try {
      const connector = createConnector({ ...options(issuerServer), tools: [] });
      const token = await issuerServer.forAddress(connector.addresses[0]!);
      const reply = await connector.handle({
        method: "POST",
        path: new URL(connector.addresses[0]!.url).pathname,
        headers: { host: "app.aannemer-x.example", authorization: `Bearer ${token}` },
        body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
      });
      expect((reply.body as { result: { tools: unknown[] } }).result.tools).toEqual([]);
    } finally {
      await issuerServer.close();
    }
  });
});

describe("the issuer", () => {
  it("is the one `authorization_servers` entry the connector publishes, as it was given", async () => {
    const connector = mount([one(address)]);
    const reply = await connector.handle({
      method: "GET",
      path: `/.well-known/oauth-protected-resource${new URL(address).pathname}`,
      headers: { host: "app.aannemer-x.example" },
    });
    expect(reply.body).toEqual({ resource: address, authorization_servers: [ISSUER], bearer_methods_supported: ["header"] });
  });
});
