import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Renders into the document and gives the container; the caller unmounts. */
export async function mount(element: ReactElement): Promise<{ container: HTMLElement; root: Root; unmount(): Promise<void> }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    root,
    async unmount() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

/** The colours a custom property has in each scheme, as `light-dark()` would give them. */
export type Palette = Record<string, { light: string; dark: string }>;

/**
 * jsdom does not resolve `var()` or `light-dark()`. This stands in for a browser's computed style: a probe whose
 * `color` is `var(--name)` reads back the colour `--name` has in the scheme in force, which is `dark` where
 * `<html data-theme="dark">` says so, or where `prefers-color-scheme: dark` matches.
 */
export function fakeBrowserColors(palette: Palette) {
  const media = new Set<() => void>();
  let prefersDark = false;
  const scheme = () => (document.documentElement.dataset["theme"] === "dark" || prefersDark ? "dark" : "light");
  const spy = vi.spyOn(window, "getComputedStyle").mockImplementation(((element: Element) => {
    const raw = (element as HTMLElement).style.color;
    const name = /^var\((--[\w-]+)\)$/.exec(raw)?.[1];
    const entry = name ? palette[name] : undefined;
    return { color: entry ? entry[scheme()] : "" } as CSSStyleDeclaration;
  }) as typeof window.getComputedStyle);
  window.matchMedia = ((query: string) => ({
    matches: prefersDark && query.includes("dark"),
    media: query,
    addEventListener: (_: string, cb: () => void) => media.add(cb),
    removeEventListener: (_: string, cb: () => void) => media.delete(cb),
  })) as unknown as typeof window.matchMedia;
  return {
    async setDark(dark: boolean) {
      await act(async () => {
        prefersDark = dark;
        media.forEach((cb) => cb());
      });
    },
    async setAttribute(dark: boolean) {
      await act(async () => {
        document.documentElement.dataset["theme"] = dark ? "dark" : "light";
      });
    },
    restore() {
      spy.mockRestore();
      delete document.documentElement.dataset["theme"];
    },
  };
}

/** An ECharts option as a test reads it: any shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Loose = Record<string, any>;
