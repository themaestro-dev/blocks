import { readFileSync } from "node:fs";

/**
 * The catalogue of assistants: the AI assistants a person can connect to a product's connector, as the vendors'
 * own pages fix them. One file, `catalogue.json` at the package's root, which Terraform can read with
 * `jsondecode(file(...))`; the package's own functions read the same file.
 */

/** One redirect address a vendor fixes, with the vendor's page it was read from and the date it was read. */
export interface AssistantCallback {
  readonly url: string;
  readonly source: string;
  /** `YYYY-MM-DD` */
  readonly read: string;
}

/** An assistant in the catalogue, under its key. It holds no client id: a product's realm names that (`<product>-<key>`). */
export interface Assistant {
  /** What a person sees on the sign-in page; the credential adds the product's name after it. */
  readonly name: string;
  /** Always `true`: Authorization Code with PKCE and no secret. */
  readonly public: true;
  readonly callbacks: readonly AssistantCallback[];
}

export interface Catalogue {
  readonly assistants: Readonly<Record<string, Assistant>>;
}

/** A client of a product's realm, as the issuer's seed holds it. The keys are in this order, and `resources` has one address. */
export interface RealmCredential {
  id: string;
  name: string;
  grantTypes: ["authorization_code"];
  redirectUris: string[];
  isConfidential: false;
  resources: [string];
}

export interface AssistantsOptions {
  /** The product's key: lower-case words joined by hyphens. It is the prefix of every client id: `<product>-<key>`. */
  product: string;
  /**
   * What the credential's name ends with, after "for". Default: the product's key. A product that seeds one realm for
   * several workspaces says which one here.
   */
  name?: string;
  /** The connector's address, as a token's `aud` names it: `https`, whole, with no port, query or trailing slash. */
  address: string;
  /** The keys of the assistants turned on, each once. An unknown key throws, naming it. */
  assistants: readonly string[];
}

/** Lower-case words joined by single hyphens: no leading, trailing or doubled hyphen, so `<product>-<key>` splits only where a hyphen is. */
const KEY = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|\[?::1?\]?|.*\.localhost)$/i;

/** The packaged catalogue, as parsed from `catalogue.json`. */
export function loadCatalogue(): Catalogue {
  return JSON.parse(readFileSync(new URL("../catalogue.json", import.meta.url), "utf8")) as Catalogue;
}

/**
 * The problems with a parsed catalogue; none when every entry is as the rules have it: a key of lower-case words, a
 * name, `public: true`, and callbacks each `https`, whole (no pattern, query, fragment, port or credentials), not
 * loopback, held once, with the vendor's page it was read from (`https`) and the date it was read.
 * An entry holds nothing else, so no secret and no client id.
 */
export function checkCatalogue(catalogue: unknown): string[] {
  const entries = (catalogue as { assistants?: unknown } | null)?.assistants;
  if (!entries || typeof entries !== "object" || Array.isArray(entries) || Object.keys(entries).length === 0)
    return ["the catalogue holds no `assistants`"];
  const problems: string[] = [];
  for (const [key, entry] of Object.entries(entries)) {
    const at = `assistant ${key}`;
    if (!KEY.test(key)) problems.push(`${at}: the key is not lower-case words joined by single hyphens`);
    for (const other of Object.keys(entries))
      if (other !== key && other.endsWith(`-${key}`))
        problems.push(`${at}: it is the end of ${other}'s key, so a product's \`${other}\` client and another product's \`${key}\` client could share an id`);
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push(`${at}: it is not an entry`);
      continue;
    }
    const e = entry as Record<string, unknown>;
    const extra = Object.keys(e).filter((k) => !["name", "public", "callbacks"].includes(k));
    if (extra.length) problems.push(`${at}: it holds more than an entry has: ${extra.join(", ")}`);
    if (typeof e.name !== "string" || !e.name.trim()) problems.push(`${at}: its name does not say what it is`);
    if (e.public !== true) problems.push(`${at}: it is not a public client (public: true)`);
    const callbacks = e.callbacks;
    if (!Array.isArray(callbacks) || callbacks.length === 0) {
      problems.push(`${at}: it holds no callback`);
      continue;
    }
    const seen = new Set<unknown>();
    callbacks.forEach((cb: unknown, i) => {
      const where = `${at}, callback ${i + 1}`;
      if (cb === null || typeof cb !== "object" || Array.isArray(cb)) {
        problems.push(`${where}: it is not an entry with a url, a source and a date`);
        return;
      }
      const c = cb as Record<string, unknown>;
      for (const k of Object.keys(c))
        if (!["url", "source", "read"].includes(k)) problems.push(`${where}: it holds ${k}, which a callback does not`);
      problems.push(...checkAddress(c.url).map((p) => `${where}: ${p}`));
      if (seen.has(c.url)) problems.push(`${where}: ${String(c.url)} is held twice`);
      seen.add(c.url);
      if (typeof c.source !== "string" || !isHttps(c.source))
        problems.push(`${where}: it names no source page of the vendor (an https address)`);
      if (!isDate(c.read)) problems.push(`${where}: it names no date it was read (YYYY-MM-DD, as a string)`);
    });
  }
  return problems;
}

function isHttps(text: string): boolean {
  try {
    const url = new URL(text);
    return url.protocol === "https:" && url.host !== "" && url.hash === "";
  } catch {
    return false;
  }
}

function isDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** The problems with one address held whole, as an issuer matches it: no pattern, no loopback, no scheme but `https`. */
function checkAddress(url: unknown): string[] {
  if (typeof url !== "string" || !url) return ["it names no address"];
  if (/[*?#{}[\]$|\\\s]/.test(url))
    return [`${url} is a pattern, or holds a query, a fragment or a character no fixed address has`];
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [`${url} is not an address`];
  }
  const problems: string[] = [];
  if (parsed.protocol !== "https:") problems.push(`${url} is not https (no custom scheme, no http)`);
  if (parsed.username || parsed.password) problems.push(`${url} holds credentials`);
  if (LOOPBACK.test(parsed.hostname)) problems.push(`${url} is a loopback address`);
  if (parsed.port) problems.push(`${url} names a port`);
  if (`${parsed.origin}${parsed.pathname}` !== url) problems.push(`${url} is not in canonical form`);
  return problems;
}

/** @internal The builders over a given catalogue, for the package's own tests; the published functions read the packaged one. */
export function resolveAssistants(options: AssistantsOptions, catalogue: Catalogue) {
  const problems = checkCatalogue(catalogue);
  if (typeof options.product !== "string" || !KEY.test(options.product))
    problems.push("the product's key is not lower-case words joined by hyphens");
  if (options.name !== undefined && (typeof options.name !== "string" || !options.name.trim()))
    problems.push("the name is empty");
  problems.push(...checkAddress(options.address).map((p) => `the address: ${p}`));
  if (typeof options.address === "string" && options.address.endsWith("/"))
    problems.push("the address: it ends with a slash, which a token's `aud` would not");
  if (!Array.isArray(options.assistants)) problems.push("`assistants` is not a list of keys");
  else if (options.assistants.some((key) => typeof key !== "string"))
    problems.push("`assistants` holds something that is not a key (a string)");
  else if (new Set(options.assistants).size !== options.assistants.length) problems.push("`assistants` names an assistant twice");
  if (problems.length) throw new Error(problems.join("\n"));
  const missing = options.assistants.filter((key) => !Object.hasOwn(catalogue.assistants, key));
  if (missing.length)
    throw new Error(
      `the list names ${missing.map((k) => `\`${String(k)}\``).join(", ")}, which the catalogue does not hold (it holds ${Object.keys(catalogue.assistants).join(", ")})`,
    );
  return options.assistants.map((key) => ({ key, assistant: catalogue.assistants[key] as Assistant }));
}

/**
 * The clients of a product's realm for the assistants turned on, in the list's order: each public, Authorization Code
 * only, with the entry's callbacks, the address as its one resource, and the assistant's name followed by
 * ` for <name>` (the product's key unless `name` is given). The client id is `<product>-<key>`.
 *
 * Throws, naming it, on an assistant the catalogue does not hold, and on a catalogue, product or address that breaks
 * the rules of {@link checkCatalogue}.
 */
export function realmCredentials(options: AssistantsOptions): RealmCredential[] {
  return credentialsFrom(options, loadCatalogue());
}

/** @internal */
export function credentialsFrom(options: AssistantsOptions, catalogue: Catalogue): RealmCredential[] {
  return resolveAssistants(options, catalogue).map(({ key, assistant }) => ({
    id: `${options.product}-${key}`,
    name: `${assistant.name} for ${options.name ?? options.product}`,
    grantTypes: ["authorization_code"],
    redirectUris: assistant.callbacks.map((cb) => cb.url),
    isConfidential: false,
    resources: [options.address],
  }));
}

/**
 * The client ids the address admits (a connector's `clients`), in the list's order: `<product>-<key>` for each
 * assistant turned on. Throws as {@link realmCredentials} does.
 */
export function admittedClients(options: AssistantsOptions): string[] {
  return clientsFrom(options, loadCatalogue());
}

/** @internal */
export function clientsFrom(options: AssistantsOptions, catalogue: Catalogue): string[] {
  return resolveAssistants(options, catalogue).map(({ key }) => `${options.product}-${key}`);
}
