import type { JWTPayload, JWTVerifyGetKey } from "jose";

/** What a product hands the connector for one request: the parts of it the connector reads, and nothing of a framework's. */
export interface ConnectorRequest {
  method: string;
  /** The path alone, as it arrived: no query string. It is compared whole with the address's path. */
  path: string;
  /** Header names in lower case, as Node gives them. */
  headers: Readonly<Record<string, string | string[] | undefined>>;
  /** The parsed JSON body, where there is one. */
  body?: unknown;
}

/** What the connector answers: a status, headers, and a body to be sent as JSON where there is one. */
export interface ConnectorResponse {
  status: number;
  headers: Record<string, string>;
  body?: unknown;
}

/**
 * One address of a connector, and the assistants it admits. A token is good at this address alone, and
 * the address answers on its own host alone.
 */
export interface ConnectorAddress {
  /**
   * The address exactly as a token's `aud` names it: an `http(s)` URL with a path, in canonical form (lower-case
   * scheme and host, no default port, no credentials, no query, fragment, trailing slash or dot segment).
   */
  url: string;
  /** The clients (`azp`) whose tokens are admitted here: one per assistant the product turned on. At least one. */
  clients: readonly string[];
  /** The product's own name for this address, given back to its admission, its tools, its name and its instructions. */
  key?: string;
}

/** The person a verified token names. Never an agent's or a service's: those are refused before this exists. */
export interface Person {
  /** The principal id, the token's `prn` claim. */
  id: string;
  /** The token's `sub`. */
  subject: string;
  /** The token's `name` or `preferred_username`, else its `email`, else its `sub`. */
  displayName: string;
  /** `false` where `displayName` is a fallback and not a name the token asserts. */
  named: boolean;
  /** The token's claims, verified. */
  claims: JWTPayload;
}

/** What the connector gives every tool that runs. `channel` and `client` are the token's, never the arguments'. */
export interface ToolCall<Context> {
  /** The tool's name. */
  name: string;
  person: Person;
  /** What the product's admission made of the person: its own context, or whatever it needs to act for them. */
  context: Context;
  address: ConnectorAddress;
  /** How the call reached the product, for it to record with every write. */
  channel: "mcp-connector";
  /** The client the token was issued to, its `azp`: it says which assistant. For the product to record with every write. */
  client: string;
  /** The call's arguments, as the assistant sent them. Validating them is the tool's. */
  arguments: unknown;
}

/** What a tool says it is. A tool must say one of the two, so the choice is made when it is written and never by default. */
export interface ToolAnnotations {
  /** The tool only reads. */
  readOnlyHint?: boolean;
  /** The tool changes something and what it changes may not be undone. */
  destructiveHint?: boolean;
}

/** A tool a product offers on its connector. The connector lists these and runs these, and nothing else. */
export interface ConnectorTool<Context = unknown> {
  name: string;
  title: string;
  description: string;
  /** A JSON Schema for the arguments, as `tools/list` carries it. */
  inputSchema: Record<string, unknown>;
  annotations: ToolAnnotations;
  /**
   * Runs the tool. What it returns is the result: plain JSON is sent as text and as `structuredContent`, a
   * {@link ToolContent} is sent as the content blocks it holds. What it throws is a result with `isError`
   * whose text is the error's message, so a message is written to be read by the assistant's model and the
   * person.
   */
  run(call: ToolCall<Context>): unknown | Promise<unknown>;
}

/** A tool's result given as MCP content blocks rather than as JSON: an image, a file's text, a resource. */
export class ToolContent {
  constructor(
    readonly content: unknown[],
    readonly structured: Record<string, unknown>,
  ) {}
}

/** Where a request's host was read from. */
export interface ArrivedHost {
  /**
   * `request-context`: the platform's own account of the host it answered for, a host name with no port,
   * compared with the address's host name. `host-header`: the `Host` header, with its port where it has one,
   * compared with the address's host and port (a default port left out on both sides).
   */
  source: "request-context" | "host-header";
  /** Absent where the source is present and unreadable: nothing is then taken to match. */
  host?: string;
}

/** One line of the connector's log. A refusal carries its reason and the client; no line ever carries a token. */
export type LogEntry = { level: "info" | "warn"; msg: string } & Record<string, unknown>;
export type Logger = (entry: LogEntry) => void;

/** Everything a product gives at mount. Nothing is read from the environment. */
export interface ConnectorOptions<Context = unknown> {
  /** Its addresses, each with the clients it admits. A host an address answers on is the address's own. */
  addresses: readonly ConnectorAddress[];
  /** Its tools. Each says whether it only reads or may be destructive, or the connector is not created. */
  tools: readonly ConnectorTool<Context>[];
  /**
   * What each person may reach: from the verified person to the product's own context, or a refusal by
   * throwing {@link Forbidden}, whose message is what the 403 says. It runs after the token is admitted and
   * before anything else; a tool never runs for a person it refused.
   */
  admit(person: Person, address: ConnectorAddress): Context | Promise<Context>;
  /** The server's name, as `initialize` gives it and a person sees it in their assistant: the product's, never the package's. */
  name: string | ((address: ConnectorAddress) => string);
  /** What `initialize` tells the assistant's model about this connector. It names no assistant. */
  instructions: string | ((address: ConnectorAddress) => string);
  /** The server's version, as `initialize` gives it. Default `0.1.0`. */
  version?: string;
  /**
   * The issuer: the `iss` a token must carry, and the one entry of `authorization_servers` the connector publishes.
   * Required: a non-empty `https` URL (`http` only for `localhost`, `127.0.0.1` or `[::1]`, for a test), or creating
   * the connector throws.
   */
  issuer: string;
  /** The issuer's keys: the address of its JWKS, or a key resolver. */
  jwks: string | URL | JWTVerifyGetKey;
  /**
   * The signing algorithms a token may use. Default: the asymmetric ones, `RS256`, `RS384`, `RS512`, `PS256`, `PS384`,
   * `PS512`, `ES256`, `ES384`, `ES512` and `EdDSA`. Creating the connector throws for `none`, for any `HS*` (a shared
   * secret signs what it verifies) and for an empty list.
   */
  algorithms?: readonly string[];
  /**
   * The host a request arrived on, as the platform reports it, never one a caller sets. **Required, and there is no
   * default: choosing it is choosing whether the host rule holds.** A function of the request.
   * - {@link gatewayArrivedHost}: ONLY behind API Gateway with the Lambda Web Adapter, the one thing that overwrites
   *   `x-amzn-request-context` on every invocation. Anywhere else a caller sets that header and passes the host rule.
   * - {@link hostHeaderArrivedHost}: for a server whose proxy sets `Host` and that cannot be reached except through
   *   that proxy. It reads `Host` and nothing else.
   * The wrong one defeats the host rule.
   */
  arrivedHost(request: ConnectorRequest): ArrivedHost;
  /** Where the connector logs. Default: nowhere. */
  log?: Logger;
}

/** A connector, created. */
export interface Connector {
  /** The addresses it was given, in the order they were given. */
  readonly addresses: readonly ConnectorAddress[];
  /** Answers a request. It does not throw for anything a caller sent; what a product's admission or tool throws other than a refusal is a 500, or an `isError` result. */
  handle(request: ConnectorRequest, options?: { log?: Logger }): Promise<ConnectorResponse>;
  /**
   * Whether an `aud` claim names a connector address of this connector. A product's own verifier uses it to refuse such
   * a token on every route that is not a connector's: a token issued for a connector is good at that address alone.
   */
  isConnectorAudience(audience: string | readonly string[] | undefined): boolean;
}
