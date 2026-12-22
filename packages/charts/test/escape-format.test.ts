import { describe, expect, it } from "vitest";
import { escapeHtml } from "../src/escape.js";
import { assertLocale, formatCell, formatNumber, formatTime } from "../src/format.js";

describe("escapeHtml", () => {
  it("leaves no character that opens an element or an attribute", () => {
    const hostile = "<img src=x onerror=alert(1)>";
    const escaped = escapeHtml(hostile);
    expect(escaped).toBe("&lt;img src=x onerror=alert(1)&gt;");
    expect(escaped).not.toMatch(/[<>"'`]/);
    expect(escapeHtml(`"a" & 'b' \`c\``)).toBe("&quot;a&quot; &amp; &#39;b&#39; &#96;c&#96;");
  });
});

describe("formats", () => {
  it("shows a currency as Intl.NumberFormat gives it for the locale", () => {
    const expected = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(1234.5);
    expect(formatNumber(1234.5, "EUR", "nl-NL")).toBe(expected);
    expect(expected).toContain("1.234,50");
    expect(formatNumber(1234.5, "EUR", "en-US")).toBe(new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" }).format(1234.5));
  });

  it("shows percent as a percentage, count as a number and a product's word after the number", () => {
    expect(formatNumber(0.125, "percent", "nl-NL")).toBe(new Intl.NumberFormat("nl-NL", { style: "percent", maximumFractionDigits: 1 }).format(0.125));
    expect(formatNumber(0.125, "percent", "en-US")).toBe("12.5%");
    expect(formatNumber(12000, "count", "nl-NL")).toBe(new Intl.NumberFormat("nl-NL").format(12000));
    expect(formatNumber(3, "seats", "en-US")).toBe("3\u00a0seats");
    expect(formatNumber(3, undefined, "en-US")).toBe("3");
  });

  it("writes the sign of a change", () => {
    expect(formatNumber(3, "count", "en-US", true)).toBe("+3");
    expect(formatNumber(-3, "count", "en-US", true)).toBe("-3");
    expect(formatNumber(0, "count", "en-US", true)).toBe("0");
  });

  it("shows a time as Intl.DateTimeFormat gives it, as finely as the text names it, unmoved by a time zone", () => {
    expect(formatTime("2026-12-22", "nl-NL")).toBe(new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 11, 22))));
    expect(formatTime("2026-12", "en-US")).toBe("Dec 2026");
    expect(formatTime("2026", "en-US")).toBe("2026");
    expect(formatTime("2026-12-22T09:30:00Z", "en-US")).toContain("Dec 22, 2026");
    expect(formatTime("not a time", "en-US")).toBe("not a time");
  });

  it("formats a cell by its column", () => {
    expect(formatCell({ key: "n", title: "N", type: "number", unit: "EUR" }, 5, "nl-NL")).toBe(formatNumber(5, "EUR", "nl-NL"));
    expect(formatCell({ key: "t", title: "T", type: "time" }, "2026-01", "en-US")).toBe("Jan 2026");
    expect(formatCell({ key: "c", title: "C", type: "category" }, "<b>", "en-US")).toBe("<b>");
    expect(formatCell(undefined, 3, "en-US")).toBe("3");
    expect(formatCell({ key: "c", title: "C", type: "category" }, undefined, "en-US")).toBe("");
  });

  it("shows a missing figure as nothing, never as NaN or 0", () => {
    const money = { key: "n", title: "N", type: "number" as const, unit: "EUR" };
    for (const missing of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, "12"]) expect(formatCell(money, missing, "en-US")).toBe("");
    expect(formatCell(money, 0, "en-US")).not.toBe("");
  });

  it("refuses to guess a locale", () => {
    expect(() => assertLocale(undefined)).toThrow(/needs a `locale`/);
    expect(() => assertLocale("")).toThrow(/needs a `locale`/);
    expect(() => assertLocale("not a locale!")).toThrow(/does not accept/);
    expect(() => assertLocale("nl-NL")).not.toThrow();
  });
});
