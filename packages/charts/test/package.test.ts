import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(import.meta.dirname, "..");
const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

function files(from: string): string[] {
  return readdirSync(from).flatMap((name) => {
    const path = join(from, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const sources = files(join(dir, "src"));
const text = (path: string) => readFileSync(path, "utf8");

describe("the package", () => {
  it("is laid out as a block, as packages/example is", () => {
    expect(manifest).toMatchObject({
      name: "@themaestro/charts",
      version: "0.1.0",
      type: "module",
      engines: { node: ">=22" },
      repository: { type: "git", url: "git+https://github.com/themaestro-dev/blocks.git", directory: "packages/charts" },
    });
    expect(manifest.private).toBeUndefined();
    for (const file of ["CHANGELOG.md", "ADOPT.md", "styles.css", "LICENSE", "tsconfig.json", "tsconfig.build.json"]) expect(existsSync(join(dir, file)), file).toBe(true);
    expect(manifest.files).toEqual(expect.arrayContaining(["dist", "CHANGELOG.md", "ADOPT.md", "styles.css"]));
  });

  it("declares the files that register ECharts as having side effects, so a bundler keeps them", () => {
    expect(manifest.sideEffects).toEqual(expect.arrayContaining(["*.css", "./dist/echarts.js"]));
    expect(text(join(dir, "src", "echarts.ts"))).toMatch(/^use\(\[/m);
  });

  it("pins echarts exactly, takes react and react-dom 19 or later as peers, and the dashboards package at its own version", () => {
    expect(manifest.dependencies.echarts).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.peerDependencies).toEqual({ react: ">=19", "react-dom": ">=19" });
    const dashboards = JSON.parse(readFileSync(join(dir, "..", "dashboards", "package.json"), "utf8"));
    expect(manifest.dependencies["@themaestro/dashboards"]).toBe(dashboards.version);
    expect(Object.keys(manifest.dependencies).sort()).toEqual(["@themaestro/dashboards", "echarts"]);
    for (const version of Object.values({ ...manifest.dependencies, ...manifest.devDependencies })) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("imports the dashboards package only from its ./definition subpath, and only for types", () => {
    for (const file of sources) {
      const source = text(file);
      for (const match of source.matchAll(/(?:from|import)\s*\(?\s*["'](@themaestro\/dashboards[^"']*)["']/g)) expect(match[1], file).toBe("@themaestro/dashboards/definition");
      for (const match of source.matchAll(/^import\s+(?!type\b)[^;]*from\s+["']@themaestro\/dashboards\/definition["']/gm)) expect.fail(`${file} imports a value from the definition: ${match[0]}`);
    }
  });

  it("imports only the ECharts modules the kinds use, never echarts whole", () => {
    const allowed = new Set(["echarts/core", "echarts/charts", "echarts/components", "echarts/renderers"]);
    const imported: string[] = [];
    for (const file of sources) {
      for (const match of text(file).matchAll(/(?:from|import|require)\s*\(?\s*["'](echarts[^"']*)["']/g)) {
        expect(allowed.has(match[1]!), `${file} imports ${match[1]}`).toBe(true);
        imported.push(`${file.slice(dir.length + 1)}:${match[1]}`);
      }
    }
    expect(imported.length).toBeGreaterThan(0);
    // One file imports ECharts, and it is loaded on the client alone.
    expect(new Set(imported.map((i) => i.split(":")[0]))).toEqual(new Set(["src/echarts.ts"]));
    const echarts = text(join(dir, "src", "echarts.ts"));
    for (const name of ["LineChart", "BarChart", "SankeyChart", "CustomChart", "GridComponent", "TooltipComponent", "LegendComponent", "DatasetComponent", "CanvasRenderer"])
      expect(echarts, name).toMatch(new RegExp(`\\b${name}\\b`));
    for (const unused of ["ScatterChart", "PieChart", "TitleComponent", "ToolboxComponent", "SVGRenderer", "DataZoomComponent"]) expect(echarts, unused).not.toMatch(new RegExp(`\\b${unused}\\b`));
  });

  it("loads ECharts on the client alone: the one file that imports it is reached only by a dynamic import", () => {
    for (const file of sources.filter((f) => !f.endsWith("echarts.ts"))) {
      expect(text(file), file).not.toMatch(/^import[^;]*["']\.\/echarts\.js["']/m);
      expect(text(file), file).not.toMatch(/^import[^;]*["']\.\.\/echarts\.js["']/m);
    }
    expect(text(join(dir, "src", "chart.tsx"))).toMatch(/import\("\.\/echarts\.js"\)/);
  });

  it("marks the components that touch the canvas or the browser as client components", () => {
    for (const name of ["chart.tsx", "panel.tsx", "tile.tsx", "theme.tsx", "dashboard.tsx"]) expect(text(join(dir, "src", name)), name).toMatch(/^"use client";/);
  });

  it("names no CSS framework, and every class name begins mc-", () => {
    for (const file of [...sources, join(dir, "styles.css"), join(dir, "package.json")])
      expect(text(file), file).not.toMatch(/tailwind|bootstrap|bulma|emotion|styled-components|@apply/i);
    for (const file of sources.filter((f) => f.endsWith(".tsx"))) {
      for (const match of text(file).matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
        for (const name of (match[1] ?? match[2] ?? "").split(/\s+/).filter(Boolean)) expect(name, file).toMatch(/^mc-/);
      }
    }
    const css = text(join(dir, "styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of css.matchAll(/\.([a-z][\w-]*)/g)) expect(match[1], "styles.css").toMatch(/^mc-/);
  });

  it("ships styles.css with layout and the --mc-* defaults only", () => {
    const css = text(join(dir, "styles.css")).replace(/\/\*[\s\S]*?\*\//g, "");
    const customProperties = [...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]!);
    for (const name of customProperties) expect(name).toMatch(/^--mc-/);
    for (const role of ["series-1", "series-8", "text", "muted", "grid", "surface", "positive", "negative", "reference", "band"]) expect(customProperties).toContain(`--mc-${role}`);
    expect(css).not.toMatch(/@import|url\(|@font-face|@media|font-family/);
  });
});
