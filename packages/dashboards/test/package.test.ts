import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as root from "../src/index.js";

const dir = join(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

describe("the package", () => {
  it("is laid out as a block, as packages/example is", () => {
    expect(manifest).toMatchObject({
      name: "@themaestro/dashboards",
      version: "0.1.0",
      type: "module",
      engines: { node: ">=22" },
      repository: { type: "git", url: "git+https://github.com/themaestro-dev/blocks.git", directory: "packages/dashboards" },
    });
    expect(manifest.private).toBeUndefined();
    for (const file of ["CHANGELOG.md", "ADOPT.md", "tsconfig.json", "tsconfig.build.json"]) expect(existsSync(join(dir, file)), file).toBe(true);
    expect(manifest.files).toEqual(expect.arrayContaining(["dist", "CHANGELOG.md", "ADOPT.md"]));
  });

  it("has one dependency, pinned exactly, and the connector as a development dependency only", () => {
    expect(Object.keys(manifest.dependencies)).toEqual(["ajv"]);
    for (const version of Object.values({ ...manifest.dependencies, ...manifest.devDependencies })) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Object.keys(manifest.devDependencies)).toEqual(["@themaestro/mcp-connector"]);
    expect(manifest.peerDependencies).toBeUndefined();
  });

  it("exports the root and the subpath ./definition", () => {
    expect(Object.keys(manifest.exports)).toEqual([".", "./definition"]);
    expect(manifest.exports["./definition"]).toEqual({ types: "./dist/definition.d.ts", default: "./dist/definition.js" });
  });

  it("gives the definition's JSON Schema from its root", () => {
    expect(root.dashboardSchema).toMatchObject({ title: "dashboard/1", additionalProperties: false });
  });

  it("has a definition subpath that imports nothing", () => {
    const source = readFileSync(join(dir, "src", "definition.ts"), "utf8");
    expect(source).not.toMatch(/^\s*import\b/m);
    expect(source).not.toMatch(/\bfrom\s+["']/);
    expect(source).not.toMatch(/\bimport\s*\(|\brequire\s*\(/);
  });

  it("imports nothing of the connector at run time", () => {
    for (const file of readdirSync(join(dir, "src"))) {
      expect(readFileSync(join(dir, "src", file), "utf8"), file).not.toMatch(/(from|import)\s*\(?\s*["']@themaestro\/mcp-connector/);
    }
  });
});
