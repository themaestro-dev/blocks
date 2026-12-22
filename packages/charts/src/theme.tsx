"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** The roles a colour plays, besides the series. */
export const COLOR_ROLES = ["text", "muted", "grid", "surface", "positive", "negative", "reference", "band"] as const;
export type ColorRole = (typeof COLOR_ROLES)[number];

/** How many series colours a panel may need: a kind draws up to 8 series. */
export const SERIES_COUNT = 8;

/**
 * The custom properties a product names for each role, by name (`--color-ink`) or as a `var(--color-ink)`. A role
 * left out takes its `--mc-*` property, whose defaults `styles.css` gives. `series` lists up to 8 properties, in
 * the order the series take them.
 */
export interface ThemeTokens {
  series?: readonly string[];
  text?: string;
  muted?: string;
  grid?: string;
  surface?: string;
  positive?: string;
  negative?: string;
  reference?: string;
  band?: string;
}

/** Every role's token, with `--mc-*` where the product named none. */
export interface FullTokens {
  series: string[];
  text: string;
  muted: string;
  grid: string;
  surface: string;
  positive: string;
  negative: string;
  reference: string;
  band: string;
}

export const DEFAULT_TOKENS: FullTokens = {
  series: Array.from({ length: SERIES_COUNT }, (_, i) => `--mc-series-${i + 1}`),
  text: "--mc-text",
  muted: "--mc-muted",
  grid: "--mc-grid",
  surface: "--mc-surface",
  positive: "--mc-positive",
  negative: "--mc-negative",
  reference: "--mc-reference",
  band: "--mc-band",
};

/** The colours of the roles, as the canvas takes them: resolved from the tokens, in the scheme now in force. */
export interface ThemeColors {
  series: string[];
  text: string;
  muted: string;
  grid: string;
  surface: string;
  positive: string;
  negative: string;
  reference: string;
  band: string;
}

/** What draws before the tokens are resolved (on the server, and for the first paint): the package's own defaults. */
export const FALLBACK_COLORS: ThemeColors = {
  series: ["#2f6fdb", "#e0833a", "#2e9d6a", "#8a5fd0", "#d1475f", "#2aa3b8", "#b59b1f", "#6b7280"],
  text: "#1f2328",
  muted: "#656d76",
  grid: "#d0d7de",
  surface: "#ffffff",
  positive: "#1a7f4b",
  negative: "#c0392b",
  reference: "#1f2328",
  band: "#2f6fdb",
};

/** The tokens with the product's names over the defaults. */
export function fullTokens(tokens: ThemeTokens | undefined): FullTokens {
  const given = tokens ?? {};
  const series = DEFAULT_TOKENS.series.map((fallback, i) => given.series?.[i] ?? fallback);
  const pick = (role: ColorRole) => given[role] ?? DEFAULT_TOKENS[role];
  return {
    series,
    text: pick("text"),
    muted: pick("muted"),
    grid: pick("grid"),
    surface: pick("surface"),
    positive: pick("positive"),
    negative: pick("negative"),
    reference: pick("reference"),
    band: pick("band"),
  };
}

/** `--color-ink` as `var(--color-ink)`; a `var(...)` is kept. */
export function asVar(token: string): string {
  const t = token.trim();
  return t.startsWith("var(") ? t : `var(${t})`;
}

/**
 * Resolves each token through a probe element: its `color` is set to `var(<token>)` and read back from its computed
 * style, so `light-dark()`, `oklch()` and a `var()` inside another all arrive as one colour the canvas can use, in
 * the scheme now in force. The probe lives inside `host`, so a custom property scoped to a region is read there.
 */
export function resolveColors(host: Element, tokens: FullTokens): ThemeColors {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  if (!view) return FALLBACK_COLORS;
  const probe = doc.createElement("span");
  probe.hidden = true;
  probe.setAttribute("aria-hidden", "true");
  probe.style.display = "none";
  host.appendChild(probe);
  try {
    const read = (token: string, fallback: string): string => {
      probe.style.color = "";
      probe.style.color = asVar(token);
      const value = view.getComputedStyle(probe).color.trim();
      return value === "" ? fallback : value;
    };
    return {
      series: tokens.series.map((token, i) => read(token, FALLBACK_COLORS.series[i] ?? "#6b7280")),
      text: read(tokens.text, FALLBACK_COLORS.text),
      muted: read(tokens.muted, FALLBACK_COLORS.muted),
      grid: read(tokens.grid, FALLBACK_COLORS.grid),
      surface: read(tokens.surface, FALLBACK_COLORS.surface),
      positive: read(tokens.positive, FALLBACK_COLORS.positive),
      negative: read(tokens.negative, FALLBACK_COLORS.negative),
      reference: read(tokens.reference, FALLBACK_COLORS.reference),
      band: read(tokens.band, FALLBACK_COLORS.band),
    };
  } finally {
    probe.remove();
  }
}

/**
 * The `--mc-*` properties of a theme, each set to the product's token for its role, so that the HTML of a panel (its
 * card, title, border, button and notes, which `styles.css` colours with `var(--mc-*)`) takes the product's colours
 * as the canvas does, in light and dark, with nothing resolved in script. A role whose token is its own `--mc-*`
 * property is left alone: `--mc-text: var(--mc-text)` would be a cycle.
 */
export function themeStyle(tokens: FullTokens): Record<string, string> {
  const style: Record<string, string> = {};
  const set = (property: string, token: string) => {
    const reference = asVar(token);
    if (reference !== `var(${property})`) style[property] = reference;
  };
  tokens.series.forEach((token, i) => set(`--mc-series-${i + 1}`, token));
  for (const role of COLOR_ROLES) set(`--mc-${role}`, tokens[role]);
  return style;
}

const sameColors = (a: ThemeColors, b: ThemeColors) => JSON.stringify(a) === JSON.stringify(b);

/** What a component under a theme reads. */
export interface ThemeValue {
  colors: ThemeColors;
  /** `var(<token>)` for each role, for HTML that takes the product's colour as it is (a change's sign, say). */
  vars: Omit<FullTokens, "series"> & { series: string[] };
}

const ThemeContext = createContext<ThemeValue | null>(null);

/** The theme in force, or `null` where no `<ChartTheme>` is above. */
export function useTheme(): ThemeValue | null {
  return useContext(ThemeContext);
}

/**
 * Names the product's own custom properties for the roles of a chart, and gives the colours they resolve to,
 * again whenever the colour scheme changes: `prefers-color-scheme`, or a change of `class`, `style` or `data-theme`
 * on `<html>`. Nothing is read from a framework.
 */
export function ChartTheme({ tokens, children }: { tokens?: ThemeTokens; children?: ReactNode }) {
  const given = JSON.stringify(tokens ?? {});
  const full = useMemo(() => fullTokens(JSON.parse(given) as ThemeTokens), [given]);
  const key = JSON.stringify(full);
  const host = useRef<HTMLDivElement>(null);
  const [colors, setColors] = useState<ThemeColors>(FALLBACK_COLORS);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const update = () => {
      const next = resolveColors(element, JSON.parse(key) as FullTokens);
      setColors((previous) => (sameColors(previous, next) ? previous : next));
    };
    update();
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : undefined;
    media?.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(element.ownerDocument.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    return () => {
      media?.removeEventListener("change", update);
      observer.disconnect();
    };
  }, [key]);

  const style = useMemo(() => themeStyle(full) as CSSProperties, [full]);

  const value = useMemo<ThemeValue>(
    () => ({
      colors,
      vars: {
        series: full.series.map(asVar),
        text: asVar(full.text),
        muted: asVar(full.muted),
        grid: asVar(full.grid),
        surface: asVar(full.surface),
        positive: asVar(full.positive),
        negative: asVar(full.negative),
        reference: asVar(full.reference),
        band: asVar(full.band),
      },
    }),
    [colors, full],
  );

  return (
    <div className="mc-theme" ref={host} style={style}>
      <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
    </div>
  );
}
