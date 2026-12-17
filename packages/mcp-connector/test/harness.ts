/**
 * What the tests share: an issuer whose keys are served as a JWKS (so a token's audience, client and kind are
 * read from a signed token as an issuer's are, not stubbed), a fictional product of the fictional tenant
 * `aannemer-x`, and a connector mounted on Fastify.
 */

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import Fastify, { type FastifyInstance } from "fastify";
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import {
  Forbidden,
  ToolContent,
  createConnector,
  gatewayArrivedHost,
  type Connector,
  type ConnectorAddress,
  type ConnectorOptions,
  type ConnectorRequest,
  type ConnectorTool,
  type ToolCall,
} from "../src/index.js";
import { registerConnector } from "../src/fastify.js";

export const ISSUER = "https://id.aannemer-x.example";
export const HERE = "app.aannemer-x.example";
export const ELSEWHERE = "functions.aannemer-x.example";
export const CLAUDE = "aannemer-x-claude-ai";
export const SECOND = "aannemer-x-second-assistant";
export const BRIDGE = "https://api.aannemer-x.example/v1/mcp";

export const NORTH: ConnectorAddress = {
  url: `https://${HERE}/v1/sites/noord/connector`,
  clients: [CLAUDE],
  key: "noord",
};
export const SOUTH: ConnectorAddress = {
  url: `https://${HERE}/v1/sites/zuid/connector`,
  clients: [CLAUDE, SECOND],
  key: "zuid",
};

export const ANN = { sub: "ann-subject", prn: "prn-h-ann000000001" };
/** A person who is a member of the south site and not of the north. */
export const BO = { sub: "bo-subject", prn: "prn-h-bo0000000001" };

export interface Issuer {
  sign(claims: JWTPayload, options?: { aud?: string | string[]; expires?: string | number; iss?: string }): Promise<string>;
  /** A token as an issuer gives one for a connector: that address alone, to a client, for a person. */
  forAddress(address: ConnectorAddress, claims?: JWTPayload): Promise<string>;
  url: string;
  fetches(): number;
  close(): Promise<void>;
}

export async function startIssuer(): Promise<Issuer> {
  const pair = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  let fetched = 0;
  const server: Server = createServer((_request, response) => {
    fetched += 1;
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const sign: Issuer["sign"] = (claims, options = {}) =>
    new SignJWT({ azp: CLAUDE, ...ANN, ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(options.iss ?? ISSUER)
      .setAudience(options.aud ?? "the-product")
      .setIssuedAt()
      .setExpirationTime(options.expires ?? "5m")
      .sign(pair.privateKey);
  return {
    sign,
    forAddress: (address, claims = {}) => sign(claims, { aud: address.url }),
    url: `http://127.0.0.1:${port}/jwks.json`,
    fetches: () => fetched,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** What the product's tools were asked to do. */
export const runs: ToolCall<Context>[] = [];

/** The product's own context for an admitted person: the site they may reach. */
export interface Context {
  member: string;
}

/** Who is a member of which site: the product's own record, which the connector never sees. */
const MEMBERS: Record<string, string[]> = { noord: [ANN.prn], zuid: [ANN.prn, BO.prn] };

const run = async (call: ToolCall<Context>) => {
  runs.push(call);
  return { ok: true, tool: call.name, site: call.address.key, asked: call.arguments };
};

const schema = { type: "object", properties: {}, additionalProperties: true };

/** The product's tools: reads, writes that are not destructive, and one that is. */
export const TOOLS: ConnectorTool<Context>[] = [
  { name: "list_projects", title: "List projects", description: "Lists the projects of the site.", inputSchema: schema, annotations: { readOnlyHint: true }, run },
  { name: "read_project", title: "Read a project", description: "Reads one project.", inputSchema: schema, annotations: { readOnlyHint: true }, run },
  { name: "search", title: "Search", description: "Searches the site.", inputSchema: schema, annotations: { readOnlyHint: true }, run },
  { name: "add_note", title: "Add a note", description: "Adds a note to a project.", inputSchema: schema, annotations: { readOnlyHint: false, destructiveHint: false }, run },
  { name: "rename_project", title: "Rename a project", description: "Renames a project.", inputSchema: schema, annotations: { readOnlyHint: false, destructiveHint: false }, run },
  { name: "remove_project", title: "Remove a project", description: "Removes a project for good.", inputSchema: schema, annotations: { destructiveHint: true }, run },
  { name: "photo", title: "A photo", description: "A photo of the site.", inputSchema: schema, annotations: { readOnlyHint: true }, async run(call) { runs.push(call); return new ToolContent([{ type: "image", data: "AA==", mimeType: "image/png" }], { shown: true }); } },
];

/** The names the product offers: the connector lists these and no other. */
export const OFFERED = TOOLS.map((t) => t.name);

export function options(issuer: Issuer, overrides: Partial<ConnectorOptions<Context>> = {}): ConnectorOptions<Context> {
  return {
    addresses: [NORTH, SOUTH],
    tools: TOOLS,
    admit(person, address) {
      if (!MEMBERS[address.key ?? ""]?.includes(person.id))
        throw new Forbidden(`${person.displayName} is not a member of ${address.key}. Membership is granted by the site, not by the token.`);
      return { member: person.id };
    },
    name: "aannemer-x-sites",
    instructions: (address) => `The projects of the site ${address.key}, read as the person who signed in. It lists the tools it offers and refuses any other.`,
    issuer: ISSUER,
    jwks: issuer.url,
    arrivedHost: gatewayArrivedHost,
    ...overrides,
  };
}

/** The options as a product gives them to the Fastify adapter, which supplies the host itself. */
export function adapterOptions(issuer: Issuer): Omit<ConnectorOptions<Context>, "arrivedHost"> {
  const { arrivedHost, ...rest } = options(issuer);
  void arrivedHost;
  return rest;
}

export interface Rpc {
  status: number;
  headers: Record<string, unknown>;
  body: {
    error?: { code: number; message: string } | string;
    message?: string;
    result?: {
      tools?: Array<{ name: string; title?: string; annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean } }>;
      content?: Array<{ type: string; text: string }>;
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
      protocolVersion?: string;
      serverInfo?: { name: string; version: string };
      instructions?: string;
      capabilities?: unknown;
    };
    id?: number | null;
  };
}

export interface World {
  app: FastifyInstance;
  connector: Connector;
  /** Posts a JSON-RPC message to an address. */
  rpc(address: ConnectorAddress, method: string, params?: Record<string, unknown>, as?: string, host?: string): Promise<Rpc>;
  /** Calls a tool and reads its result. */
  tool(address: ConnectorAddress, name: string, args: Record<string, unknown>, as: string): Promise<{ ok: boolean; text: string; body: Record<string, any> }>; // eslint-disable-line @typescript-eslint/no-explicit-any
  stop(): Promise<void>;
}

export const pathOf = (address: ConnectorAddress) => new URL(address.url).pathname;
export const metadataPathOf = (address: ConnectorAddress) => `/.well-known/oauth-protected-resource${pathOf(address)}`;
export const challenge = (address: ConnectorAddress) =>
  `Bearer resource_metadata="https://${HERE}${metadataPathOf(address)}"`;

let rpcId = 0;

/** The connector mounted on Fastify, beside two routes of the product's own that it must leave alone. */
export async function startWorld(issuer: Issuer, overrides: Partial<ConnectorOptions<Context>> = {}): Promise<World> {
  const app = Fastify();
  const { arrivedHost, ...rest } = options(issuer, overrides);
  const connector = registerConnector<Context>(app, { ...rest, ...(overrides.arrivedHost ? { arrivedHost } : {}) });
  app.get("/health", async () => ({ ok: true }));
  app.get("/.well-known/oauth-protected-resource", async () => ({ resource: BRIDGE }));
  app.post("/v1/mcp", async () => ({ jsonrpc: "2.0", id: 1, result: { tools: [] } }));
  await app.ready();

  const rpc: World["rpc"] = async (address, method, params = {}, as, host = HERE) => {
    rpcId += 1;
    const response = await app.inject({
      method: "POST",
      url: pathOf(address),
      headers: { host, ...(as ? { authorization: `Bearer ${as}` } : {}) },
      payload: { jsonrpc: "2.0", id: rpcId, method, params },
    });
    return {
      status: response.statusCode,
      headers: response.headers,
      body: response.body ? (JSON.parse(response.body) as Rpc["body"]) : {},
    };
  };
  return {
    app,
    connector,
    rpc,
    async tool(address, name, args, as) {
      const reply = await rpc(address, "tools/call", { name, arguments: args }, as);
      expectOk(reply.status === 200, `${name}: ${reply.status} ${JSON.stringify(reply.body)}`);
      const result = reply.body.result!;
      const text = result.content?.[0]?.text ?? "";
      return { ok: !result.isError, text, body: result.isError || !text ? {} : (JSON.parse(text) as Record<string, any>) }; // eslint-disable-line @typescript-eslint/no-explicit-any
    },
    stop: () => app.close(),
  };
}

function expectOk(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

/** A request for the core, with no framework between. */
export function request(address: ConnectorAddress, init: Partial<ConnectorRequest> & { token?: string } = {}): ConnectorRequest {
  const { token, ...rest } = init;
  return {
    method: "POST",
    path: pathOf(address),
    headers: { host: HERE, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    ...rest,
  };
}

export { createConnector };
