import { ChartTheme, Dashboard, type ResolvedDashboard, type ResolvedPanel } from "@themaestro/charts";
import { useState } from "react";

/** The product's own custom properties, which `page.css` writes with `light-dark()`: a product names its own. */
export const tokens = {
  series: ["--acme-blue", "--acme-orange", "--acme-green", "--acme-violet", "--acme-rose", "--acme-teal"],
  text: "--acme-ink",
  muted: "--acme-soft",
  grid: "--acme-line",
  surface: "--acme-card",
  positive: "--acme-good",
  negative: "--acme-bad",
  reference: "--acme-ink",
  band: "--acme-blue",
} as const;

/** A panel's definition in one line: the query, its parameters, and what is drawn from which columns. */
export function definitionLine({ panel }: ResolvedPanel): string {
  const params = panel.query.params ? JSON.stringify(panel.query.params) : "";
  const encode = Object.entries(panel.encode)
    .map(([role, key]) => `${role}=${Array.isArray(key) ? key.join(",") : key}`)
    .join(" ");
  return `${panel.query.name}(${params}) \u2192 ${panel.kind} ${encode}`;
}

type Scheme = "auto" | "light" | "dark";

/** Sets the colour scheme of the page: the system's, or light, or dark. The charts follow it with no reload. */
function SchemeSwitch() {
  const [scheme, setScheme] = useState<Scheme>("auto");
  const choose = (next: Scheme) => {
    setScheme(next);
    if (next === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
  };
  return (
    <div className="scheme" role="group" aria-label="Colour scheme">
      {(["auto", "light", "dark"] as const).map((name) => (
        <button key={name} type="button" aria-pressed={scheme === name} onClick={() => choose(name)}>
          {name}
        </button>
      ))}
    </div>
  );
}

export function App({ resolved }: { resolved: ResolvedDashboard }) {
  return (
    <main>
      <SchemeSwitch />
      <ChartTheme tokens={tokens}>
        <Dashboard
          resolved={resolved}
          locale="en-GB"
          headingLevel={1}
          footer={(panel) => <code className="definition">{definitionLine(panel)}</code>}
        />
      </ChartTheme>
    </main>
  );
}
