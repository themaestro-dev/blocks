/**
 * The catalogue of assistants and the two builders: what the catalogue holds, the rules that refuse an entry, and
 * the credentials and clients a product's realm is given. Product and workspace names are invented.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  admittedClients,
  checkCatalogue,
  loadCatalogue,
  realmCredentials,
  type AssistantsOptions,
  type Catalogue,
} from "../src/index.js";
import { clientsFrom, credentialsFrom } from "../src/assistants.js";

const ADDRESS = "https://api.example.test/v1/sites/noord/connector";
const options = (over: Partial<AssistantsOptions> = {}): AssistantsOptions => ({
  product: "acme",
  address: ADDRESS,
  assistants: ["claude-ai"],
  ...over,
});

type Entry = Record<string, unknown> & { callbacks: Record<string, unknown>[] };
type Mutable = { assistants: Record<string, Entry> };
const catalogue = (): Mutable =>
  JSON.parse(readFileSync(new URL("../catalogue.json", import.meta.url), "utf8")) as Mutable;
const claude = (c: Mutable): Entry => c.assistants["claude-ai"]!;
const asCatalogue = (c: Mutable) => c as unknown as Catalogue;

describe("the catalogue (AC-1)", () => {
  it("holds claude-ai, each callback with the vendor's page and the date it was read, and passes its own rules", () => {
    expect(checkCatalogue(loadCatalogue())).toEqual([]);
    expect(Object.keys(loadCatalogue().assistants)).toEqual(["claude-ai"]);
    const entry = claude(catalogue());
    expect(entry.public).toBe(true);
    expect(String(entry.name).trim()).not.toBe("");
    expect(entry.callbacks.map((c) => c.url)).toEqual([
      "https://claude.ai/api/mcp/auth_callback",
      "https://claude.com/api/mcp/auth_callback",
    ]);
    expect(entry.callbacks[0]).toMatchObject({
      source: "https://claude.com/docs/connectors/building/authentication",
      read: "2026-12-17",
    });
    expect(entry.callbacks[1]).toMatchObject({
      source:
        "https://support.anthropic.com/en/articles/11503834-building-custom-connectors-via-remote-mcp-servers",
      read: "2026-12-17",
    });
  });

  it("holds no client id, which is the product's to name", () => {
    expect(claude(catalogue())).not.toHaveProperty("client_id");
  });

  const source = "https://claude.com/docs";
  const cases: Record<string, (e: Entry) => void> = {
    "an entry without a source page": (e) => delete e.callbacks[0]!.source,
    "a source that is not a page": (e) => (e.callbacks[0]!.source = "claude docs"),
    "a source that is not https": (e) => (e.callbacks[0]!.source = "http://claude.com/docs"),
    "an entry without a date": (e) => delete e.callbacks[1]!.read,
    "a date that is not one": (e) => (e.callbacks[1]!.read = "2026-13-45"),
    "a date in another form": (e) => (e.callbacks[1]!.read = "17 December 2026"),
    "a callback that is not https": (e) => (e.callbacks[0]!.url = "http://claude.ai/api/mcp/auth_callback"),
    "a loopback callback": (e) => e.callbacks.push({ url: "https://localhost/callback", source, read: "2026-12-17" }),
    "a loopback address callback": (e) =>
      e.callbacks.push({ url: "https://127.0.0.1/callback", source, read: "2026-12-17" }),
    "an http loopback callback": (e) =>
      e.callbacks.push({ url: "http://localhost:9416/callback", source, read: "2026-12-17" }),
    "a custom-scheme callback": (e) => e.callbacks.push({ url: "claude://auth/callback", source, read: "2026-12-17" }),
    "a pattern callback": (e) => (e.callbacks[0]!.url = "https://*.claude.ai/api/mcp/auth_callback"),
    "a callback with a query": (e) => (e.callbacks[0]!.url = "https://claude.ai/api/mcp/auth_callback?x=1"),
    "a callback held twice": (e) => e.callbacks.push({ ...e.callbacks[0]! }),
    "no callback": (e) => (e.callbacks = []),
    "a non-public client": (e) => (e.public = false),
    "a client with no public flag": (e) => delete e.public,
    "a secret": (e) => (e.secret = "x"),
    "a client id of its own": (e) => (e.client_id = "claude"),
    "a nameless entry": (e) => (e.name = " "),
  };
  for (const [what, change] of Object.entries(cases))
    it(`refuses ${what}`, () => {
      const c = catalogue();
      change(claude(c));
      expect(checkCatalogue(c).length, what).toBeGreaterThan(0);
    });

  it("refuses an empty catalogue, and a key that is not words joined by hyphens", () => {
    expect(checkCatalogue({ assistants: {} }).length).toBeGreaterThan(0);
    const c = catalogue();
    c.assistants["Claude AI"] = claude(c);
    expect(checkCatalogue(c).length).toBeGreaterThan(0);
  });
});

describe("the two builders (AC-2)", () => {
  it("build the realm's credential: <product>-<key>, public, Authorization Code only, the callbacks, the address alone", () => {
    expect(realmCredentials(options())).toEqual([
      {
        id: "acme-claude-ai",
        name: "Claude, claude.ai connector for acme",
        grantTypes: ["authorization_code"],
        redirectUris: ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"],
        isConfidential: false,
        resources: [ADDRESS],
      },
    ]);
  });

  it("keep the keys of the credential in the order a seed holds them, so a seed written from them does not move", () => {
    expect(Object.keys(realmCredentials(options())[0]!)).toEqual([
      "id",
      "name",
      "grantTypes",
      "redirectUris",
      "isConfidential",
      "resources",
    ]);
  });

  it("end the name with the product's name where one is given, and keep the id on the product's key", () => {
    const [credential] = realmCredentials(options({ name: "acme-noord" }));
    expect(credential).toMatchObject({ id: "acme-claude-ai", name: "Claude, claude.ai connector for acme-noord" });
  });

  it("name the clients the address admits, in the list's order, and none for none", () => {
    expect(admittedClients(options())).toEqual(["acme-claude-ai"]);
    expect(admittedClients(options({ assistants: [] }))).toEqual([]);
    expect(realmCredentials(options({ assistants: [] }))).toEqual([]);
    const two = catalogue();
    const other = JSON.parse(JSON.stringify(claude(two))) as Entry;
    other.callbacks = [
      { url: "https://other.example.test/callback", source: "https://other.example.test/docs", read: "2026-12-18" },
    ];
    two.assistants["other-ai"] = other;
    const both = options({ assistants: ["other-ai", "claude-ai"] });
    expect(clientsFrom(both, asCatalogue(two))).toEqual(["acme-other-ai", "acme-claude-ai"]);
    expect(credentialsFrom(both, asCatalogue(two)).map((c) => c.redirectUris)).toEqual([
      ["https://other.example.test/callback"],
      ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"],
    ]);
  });

  it("give two products' clients different ids, and refuse what would make two the same", () => {
    // `<product>-<key>` alone is not unique: product `acme` with `claude-ai` equals product `acme-claude` with `ai`.
    // The rule that closes it: a product's key has single hyphens only, and no catalogue key is the end of another's.
    const ids = ["acme", "acme-claude", "claude"].flatMap((product) => admittedClients(options({ product })));
    expect(new Set(ids).size).toBe(ids.length);
    for (const product of ["acme-", "acme--x", "-acme", "Acme"])
      expect(() => admittedClients(options({ product })), product).toThrow(/product's key/);
    const c = catalogue();
    c.assistants["ai"] = JSON.parse(JSON.stringify(claude(c))) as Entry;
    expect(checkCatalogue(c).join("\n")).toMatch(/share an id/);
    expect(() => clientsFrom(options({ assistants: ["ai"] }), asCatalogue(c))).toThrow(/share an id/);
    const doubled = catalogue();
    doubled.assistants["claude--ai"] = claude(doubled);
    expect(checkCatalogue(doubled).length).toBeGreaterThan(0);
  });

  it("refuse an assistant that is not a string, even one that reads as a key", () => {
    const sly = { toString: () => "claude-ai" } as unknown as string;
    expect(() => admittedClients(options({ assistants: [sly] }))).toThrow(/not a key/);
    expect(() => realmCredentials(options({ assistants: [7 as unknown as string] }))).toThrow(/not a key/);
  });

  it("throw, naming it, on a key the catalogue does not hold", () => {
    expect(() => realmCredentials(options({ assistants: ["claude-ai", "chatgpt"] }))).toThrow(
      /`chatgpt`, which the catalogue does not hold \(it holds claude-ai\)/,
    );
    expect(() => admittedClients(options({ assistants: ["chatgpt"] }))).toThrow(/`chatgpt`/);
  });

  it("throw on an assistant named twice, a product key that is not one, and an address that is not whole https", () => {
    expect(() => admittedClients(options({ assistants: ["claude-ai", "claude-ai"] }))).toThrow(/twice/);
    expect(() => admittedClients(options({ product: "Acme Inc" }))).toThrow(/product's key/);
    for (const address of ["http://api.example.test/mcp", `${ADDRESS}/`, `${ADDRESS}?x=1`, "https://localhost/mcp", ""])
      expect(() => realmCredentials(options({ address })), address).toThrow(/the address/);
  });

  it("throw on a catalogue that breaks the rules, rather than build from it", () => {
    const c = catalogue();
    claude(c).public = false;
    expect(() => credentialsFrom(options(), asCatalogue(c))).toThrow(/not a public client/);
  });
});
