// Builds the example page: one static HTML file, `dist/index.html`, that draws the example dashboard with every kind
// in light and dark. The dashboard is saved through the four tools and resolved here, on the server, with its tables
// in the HTML; the page's script then draws the charts. Run it with `npm run example` at the repository's root, which
// builds the two packages first.
import { build } from "esbuild";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

// The example's tsconfig maps the packages to their sources for the type check; the page takes them as built.
/** @type {import("esbuild").BuildOptions} */
const common = {
  absWorkingDir: here,
  bundle: true,
  jsx: "automatic",
  logLevel: "warning",
  write: false,
  tsconfigRaw: { compilerOptions: { jsx: "react-jsx" } },
};

// The page's script: React, the charts and ECharts, in one file with no import left to resolve.
const client = await build({
  ...common,
  entryPoints: ["src/client.tsx"],
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
const script = client.outputFiles?.[0]?.text ?? "";

// The server render: our own files only; the packages are loaded from node_modules as they are.
const server = await build({
  ...common,
  entryPoints: ["src/render.tsx"],
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: join(dist, "render.mjs"),
});
writeFileSync(join(dist, "render.mjs"), server.outputFiles?.[0]?.text ?? "");
const { render } = await import(pathToFileURL(join(dist, "render.mjs")).href);
const { html, json } = await render();
rmSync(join(dist, "render.mjs"));

const styles = [readFileSync(join(here, "..", "..", "packages", "charts", "styles.css"), "utf8"), readFileSync(join(here, "page.css"), "utf8")].join("\n");
const page = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Acme's year: an example dashboard</title>
<style>
${styles}
</style>
</head>
<body>
<div id="root">${html}</div>
<script type="application/json" id="resolved">${json}</script>
<script>${script.replaceAll("</script", "<\\/script")}</script>
</body>
</html>
`;
writeFileSync(join(dist, "index.html"), page);
console.log(`Wrote ${join("examples", "dashboards", "dist", "index.html")} (${Math.round(page.length / 1024)} KB).`);
