/**
 * The connector's core: a request in, a response out, and no web framework. The contract, point by point:
 *
 * 1. It answers only on the host of the address it was given, as the platform reports that host, and 404 elsewhere
 *    and for an address it does not know, before a token is read.
 * 2. It answers 401 to every request without a valid token, `initialize` included, saying where the sign-in is
 *    published (RFC 9728), and publishes that document.
 * 3. It admits a token only when it is signed by the issuer's keys and in date, issued for this address alone, to a
 *    client the address admits, and a person's; then it asks the product whether the person may reach anything.
 * 4. It speaks Streamable HTTP, stateless, POST, JSON-RPC.
 * 5. It lists and runs only the tools the product named.
 * 6. It refuses a call that names `channel` or `client`, and gives every tool the person, the channel and the client.
 * 7. It logs a refusal with its reason and the client, never the token.
 */

import { addressPath, checkAddress, metadataAddress, metadataPath } from "./address.js";
import { Forbidden, Unauthenticated } from "./errors.js";
import { checkTools, listing } from "./tools.js";
import { arrivedAtAddress } from "./host.js";
import { checkAlgorithms, createVerifier, type VerifiedToken } from "./verify.js";
import {
  ToolContent,
  type Connector,
  type ConnectorAddress,
  type ConnectorOptions,
  type ConnectorRequest,
  type ConnectorResponse,
  type LogEntry,
  type Logger,
  type Person,
} from "./types.js";

/** The MCP protocol version the connector speaks. */
export const PROTOCOL_VERSION = "2025-06-18";

interface JsonRpcRequest {
  jsonrpc?: "2.0";
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): ConnectorResponse => ({
  status,
  headers,
  body,
});

const NOT_FOUND = { error: "not_found", message: "This address has no connector." } as const;

/**
 * A call that names `channel` or `client` is refused, not ignored, so nothing it supplies is mistaken for what the
 * product records.
 */
function refuseSuppliedVia(tool: string, args: unknown): void {
  if (typeof args !== "object" || args === null) return;
  for (const field of ["channel", "client"] as const) {
    if (Object.hasOwn(args, field)) {
      throw new Forbidden(
        `\`${field}\` is how a call reached the product, and the connector records it from the token; \`${tool}\` does not take it.`,
      );
    }
  }
}

/** The refusals a person's token can meet beyond its signature, audience and expiry. */
function admitToken(token: VerifiedToken, address: ConnectorAddress): string {
  if (!token.client)
    throw new Forbidden("This token names no client (`azp`), and a connector admits only the clients it names.");
  if (!address.clients.includes(token.client))
    throw new Forbidden(`This connector does not admit tokens issued to the client \`${token.client}\`.`);
  if (token.kind !== "human")
    throw new Forbidden(
      `A connector is for a person's own token, and this one is ${token.kind === "agent" ? "an agent" : "a " + token.kind}'s.`,
    );
  return token.client;
}

const lowerCased = (headers: ConnectorRequest["headers"]): ConnectorRequest["headers"] =>
  Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** What a connector cannot be created without: a function where a function is called, an issuer that can be compared. */
function checkOptions<Context>(options: ConnectorOptions<Context>): void {
  if (typeof options.issuer !== "string" || options.issuer === "")
    throw new Error("The connector's `issuer` is required: a token's `iss` is compared with it.");
  let issuer: URL;
  try {
    issuer = new URL(options.issuer);
  } catch {
    throw new Error(`The connector's issuer ${JSON.stringify(options.issuer)} is not a URL.`);
  }
  if (issuer.protocol !== "https:" && !(issuer.protocol === "http:" && LOCAL.has(issuer.hostname)))
    throw new Error(`The connector's issuer ${JSON.stringify(options.issuer)} is not an https URL.`);
  const jwks = options.jwks as unknown;
  if (typeof jwks !== "function" && !(jwks instanceof URL) && (typeof jwks !== "string" || jwks === ""))
    throw new Error("The connector's `jwks` is the address of the issuer's keys, or a key resolver.");
  if (typeof options.arrivedHost !== "function")
    throw new Error(
      "The connector's `arrivedHost` is required: a function from the request to the host it arrived on. Choose `gatewayArrivedHost` (only behind API Gateway with the Lambda Web Adapter) or `hostHeaderArrivedHost` (only where a proxy sets `Host` and the server cannot be reached past it).",
    );
  if (typeof options.admit !== "function") throw new Error("The connector's `admit` is required: it says what each person may reach.");
  if (!Array.isArray(options.addresses) || !Array.isArray(options.tools))
    throw new Error("The connector's `addresses` and `tools` are lists.");
  if (options.algorithms !== undefined) checkAlgorithms(options.algorithms);
}

/**
 * Creates a connector. Throws, naming what is wrong, for an issuer that is missing or not https, an `arrivedHost` or
 * `admit` that is not a function, algorithms that name `none` or an `HS*`, an address that is not canonical or admits no client, for
 * two addresses that are one, and for a tool that does not say whether it only reads or may be destructive.
 */
export function createConnector<Context = unknown>(options: ConnectorOptions<Context>): Connector {
  checkOptions(options);
  const addresses = [...options.addresses];
  const seen = new Set<string>();
  for (const address of addresses) {
    checkAddress(address);
    if (seen.has(address.url)) throw new Error(`The connector address ${JSON.stringify(address.url)} is given twice.`);
    seen.add(address.url);
  }
  const tools = checkTools(options.tools);
  const verifier = createVerifier(options.issuer, options.jwks, options.algorithms);
  const version = options.version ?? "0.1.0";
  const text = (value: string | ((address: ConnectorAddress) => string), address: ConnectorAddress): string =>
    typeof value === "function" ? value(address) : value;

  // Each route is a method and a path, and an address answers on its own host: a path two addresses share (on two
  // hosts) is told apart by the host the request arrived on.
  const routes = addresses.flatMap((address) => [
    { method: "POST", path: addressPath(address), kind: "mcp" as const, address },
    { method: "GET", path: metadataPath(address), kind: "metadata" as const, address },
  ]);
  const audiences = new Set(addresses.map((a) => a.url));

  async function handle(request: ConnectorRequest, per?: { log?: Logger }): Promise<ConnectorResponse> {
    const logger: Logger = per?.log ?? options.log ?? (() => undefined);
    const log = (entry: LogEntry) => logger(entry);
    const req: ConnectorRequest = { ...request, headers: lowerCased(request.headers) };

    const candidates = routes.filter((r) => r.method === req.method && r.path === req.path);
    if (candidates.length === 0) return json(404, NOT_FOUND);
    // A connector exists at its own address and nowhere else: another host's answer is the answer for an address
    // it does not know, given before a token is read.
    const arrived = options.arrivedHost(req);
    const route = candidates.find((r) => arrivedAtAddress(arrived, r.address));
    log({
      level: "info",
      msg: "connector host",
      path: req.path,
      source: arrived.source,
      arrived: arrived.host,
      here: route !== undefined,
    });
    if (!route) return json(404, NOT_FOUND);
    const { address } = route;

    if (route.kind === "metadata") {
      return json(200, {
        resource: address.url,
        authorization_servers: [options.issuer],
        bearer_methods_supported: ["header"],
      });
    }

    const challenge = (reason: string) => {
      log({ level: "warn", msg: "connector refused: unauthenticated", reason, path: req.path });
      return json(
        401,
        { error: "unauthenticated", message: reason },
        { "www-authenticate": `Bearer resource_metadata="${metadataAddress(address)}"` },
      );
    };

    // Whoever asks, whatever they ask: no valid token for this address is a 401 that says where to sign in.
    // Expired included.
    const authorization = req.headers["authorization"];
    const header = Array.isArray(authorization) ? authorization[0] : authorization;
    if (!header?.startsWith("Bearer ")) return challenge("This endpoint needs a bearer token.");
    let token: VerifiedToken;
    try {
      token = await verifier.verify(header.slice("Bearer ".length), address.url);
    } catch (error) {
      if (error instanceof Unauthenticated) return challenge(error.message);
      log({ level: "warn", msg: "connector token check failed", err: (error as Error).message });
      return json(500, { error: "internal", message: "The connector could not check this token." });
    }

    let client: string;
    let context: Context;
    const person: Person = {
      id: token.prn,
      subject: token.subject,
      displayName: token.displayName,
      named: token.named,
      claims: token.claims,
    };
    try {
      // The client and the kind, then the product's own admission: a 403 saying what is missing.
      client = admitToken(token, address);
      context = await options.admit(person, address);
    } catch (error) {
      if (error instanceof Forbidden) {
        log({ level: "warn", msg: "connector refused: forbidden", reason: error.message, client: token.client, path: req.path });
        return json(403, { error: "forbidden", message: error.message });
      }
      log({ level: "warn", msg: "connector admission failed", err: (error as Error).message, client: token.client });
      return json(500, { error: "internal", message: "The connector could not admit this person." });
    }

    const message = req.body as JsonRpcRequest | null | undefined;
    const id = message?.id ?? null;
    const respond = (result: unknown) => json(200, { jsonrpc: "2.0", id, result });
    const fail = (code: number, error: string) => json(200, { jsonrpc: "2.0", id, error: { code, message: error } });

    try {
      switch (message?.method) {
        case "initialize":
          return respond({
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: { name: text(options.name, address), version },
            instructions: text(options.instructions, address),
          });

        case "notifications/initialized":
          return { status: 202, headers: {} };

        case "tools/list":
          return respond({ tools: [...tools.values()].map(listing) });

        case "tools/call": {
          const name = String(message.params?.name ?? "");
          // Before anything is read or run: a tool the product did not name is not run, whatever the token says.
          const tool = tools.get(name);
          if (!tool)
            throw new Error(
              `The connector does not offer \`${name}\`. It offers: ${[...tools.keys()].join(", ")}.`,
            );
          const args = (message.params?.arguments as unknown) ?? {};
          refuseSuppliedVia(name, args);
          const result = await tool.run({
            name,
            person,
            context,
            address,
            channel: "mcp-connector",
            client,
            arguments: args,
          });
          if (result instanceof ToolContent) return respond({ content: result.content, structuredContent: result.structured });
          return respond({
            content: [{ type: "text", text: JSON.stringify(result ?? null, null, 2) }],
            structuredContent: result ?? null,
          });
        }

        default:
          return fail(-32601, `Method not found: ${message?.method}`);
      }
    } catch (error) {
      const err = error as Error;
      log({
        level: "warn",
        msg: "connector call failed",
        reason: err.message,
        method: message?.method,
        client,
        refused: error instanceof Forbidden,
      });
      // A tool's refusal is a result the assistant's model reads; any other failure is a protocol error.
      if (message?.method === "tools/call") {
        return respond({ content: [{ type: "text", text: err.message }], isError: true });
      }
      return fail(-32603, err.message);
    }
  }

  return {
    addresses,
    handle,
    isConnectorAudience(audience) {
      if (audience === undefined) return false;
      return (typeof audience === "string" ? [audience] : audience).some((aud) => audiences.has(aud));
    },
  };
}
