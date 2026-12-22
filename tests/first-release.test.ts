import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRelease } from "../scripts/release-tag.mjs";

const root = join(import.meta.dirname, "..");
const read = (...parts: string[]) => readFileSync(join(root, ...parts), "utf8");

describe.each([
  ["dashboards", "@themaestro/dashboards", ["dist/index.js", "dist/definition.js", "CHANGELOG.md", "ADOPT.md"]],
  ["charts", "@themaestro/charts", ["dist/index.js", "dist/echarts.js", "styles.css", "CHANGELOG.md", "ADOPT.md"]],
] as const)("the first release of %s", (dir, name, shipped) => {
  const manifest = JSON.parse(read("packages", dir, "package.json"));

  it(`passes the release workflow's own checks for the tag ${dir}@0.1.0`, () => {
    expect(checkRelease(`${dir}@0.1.0`, root)).toEqual({ dir: `packages/${dir}`, name, version: "0.1.0", distTag: "latest" });
  });

  it("holds version 0.1.0, its repository and directory, and ships dist, the changelog and the adoption guide", () => {
    expect(manifest.version).toBe("0.1.0");
    expect(manifest.repository).toEqual({ type: "git", url: "git+https://github.com/themaestro-dev/blocks.git", directory: `packages/${dir}` });
    expect(manifest.files).toEqual(expect.arrayContaining(["dist", "CHANGELOG.md", "ADOPT.md"]));
  });

  it("has a changelog entry for 0.1.0 and no tag it is not ready for", () => {
    expect(read("packages", dir, "CHANGELOG.md")).toMatch(/^## 0\.1\.0\b/m);
  });

  it("packs what it ships, from a dry run, and nothing of its sources or tests", () => {
    const [packed] = JSON.parse(
      execFileSync("npm", ["pack", "--dry-run", "--json", "--workspace", name], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
    ) as { files: { path: string }[] }[];
    const paths = packed!.files.map((f) => f.path);
    for (const file of shipped) expect(paths, file).toContain(file);
    expect(paths.filter((p) => /^(src|test)\//.test(p))).toEqual([]);
  });
});

describe("the adoption guides", () => {
  const sections = [/^## 1\. What it is for$/m, /^## 2\. What you need first$/m, /^## 3\. How to take it in$/m, /^## 4\. How to try it$/m, /^## 5\. How to leave it$/m];
  const steps = (text: string) => {
    const section = text.split(/^## 3\. How to take it in$/m)[1]!.split(/^## 4\./m)[0]!;
    return [...section.matchAll(/^(\d)\. \*\*([^*]+)/gm)].map((m) => [Number(m[1]), m[2]!] as const);
  };

  it.each(["connector", "dashboards", "charts"].map((d) => (d === "connector" ? "mcp-connector" : d)))("%s has the five sections of the connector's guide, in order", (dir) => {
    const text = read("packages", dir, "ADOPT.md");
    const at = sections.map((s) => text.search(s));
    expect(at.every((i) => i >= 0), dir).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it.each(["dashboards", "charts"])("%s takes its steps in the order of ADR-0091 section 6: catalogue, add, store and tools, resolve, tokens and locale, checks", (dir) => {
    const found = steps(read("packages", dir, "ADOPT.md"));
    expect(found.map(([n]) => n)).toEqual([1, 2, 3, 4, 5, 6]);
    const words = [/catalogue/i, /add the package/i, /store/i, /resolve/i, /tokens|theme/i, /checks/i];
    found.forEach(([, title], i) => expect(title, `step ${i + 1}`).toMatch(words[i]!));
  });

  it("says in the dashboards guide what the product supplies, what the block refuses, that no tool returns a figure or deletes, and how to mount the tools", () => {
    const text = read("packages", "dashboards", "ADOPT.md");
    expect(text).toMatch(/What your product supplies:\*\* the catalogue, the store, and the context/);
    expect(text).toMatch(/What the block refuses:\*\*/);
    expect(text).toMatch(/No tool returns a figure/);
    expect(text).toMatch(/no tool\s+deletes/);
    expect(text).toMatch(/@themaestro\/mcp-connector/);
    expect(text).toMatch(/your own MCP server/);
  });

  it("shows in the charts guide ChartTheme naming a product's custom properties, that locale must be given, that the table is rendered on the server, and the weight of ECharts", () => {
    const text = read("packages", "charts", "ADOPT.md");
    expect(text).toMatch(/<ChartTheme[\s\S]*series: \["--color-chart-1"/);
    expect(text).toMatch(/\*\*`locale` must be given\*\*/);
    expect(text).toMatch(/The table is rendered on the server/);
    expect(text).toMatch(/KB\s+minified/);
  });
});

describe("the README", () => {
  it("names both packages in its layout, each in one line", () => {
    const lines = read("README.md").split("\n");
    for (const name of ["packages/dashboards/", "packages/charts/", "examples/dashboards/"]) expect(lines.filter((l) => l.includes(name)).length, name).toBe(1);
  });
});
