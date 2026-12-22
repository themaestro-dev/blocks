import type { Column } from "@themaestro/dashboards/definition";

/**
 * `locale` is given by the product and never guessed: a missing or malformed one throws, saying so, rather than
 * drawing figures in the reader's language by accident.
 */
export function assertLocale(locale: unknown): asserts locale is string {
  if (typeof locale !== "string" || locale.trim() === "")
    throw new Error("@themaestro/charts needs a `locale` (a BCP 47 tag such as \"nl-NL\") from the product; it never guesses one.");
  try {
    new Intl.NumberFormat(locale);
  } catch {
    throw new Error(`@themaestro/charts was given the locale ${JSON.stringify(locale)}, which Intl does not accept.`);
  }
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = numberFormats.get(key);
  if (!format) numberFormats.set(key, (format = new Intl.NumberFormat(locale, options)));
  return format;
}

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) dateFormats.set(key, (format = new Intl.DateTimeFormat(locale, options)));
  return format;
}

/** Whether Intl knows a three-letter code as a currency. */
function isCurrency(unit: string): boolean {
  if (!/^[A-Z]{3}$/.test(unit)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: unit });
    return true;
  } catch {
    return false;
  }
}

/**
 * A number as its column's unit says: a currency code as that currency, `percent` as a percentage (the figure is
 * a fraction: 0.125 is 12.5%), `count` and a column with no unit as a plain number, and a product's own word as
 * the number followed by the word. `sign` writes the sign of a change: `+3`, `-3`.
 */
export function formatNumber(value: number, unit: string | undefined, locale: string, sign = false): string {
  const signDisplay = sign ? ({ signDisplay: "exceptZero" } as const) : {};
  if (unit === undefined || unit === "count") return numberFormat(locale, signDisplay).format(value);
  if (unit === "percent") return numberFormat(locale, { style: "percent", maximumFractionDigits: 1, ...signDisplay }).format(value);
  if (isCurrency(unit)) return numberFormat(locale, { style: "currency", currency: unit, ...signDisplay }).format(value);
  return `${numberFormat(locale, signDisplay).format(value)}\u00a0${unit}`;
}

/** The moment an ISO 8601 text names, and how finely it names it. */
function parseIso(text: string): { date: Date; precision: "year" | "month" | "day" | "time" } | undefined {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(T.*)?)?)?$/.exec(text);
  if (!m) return undefined;
  const year = Number(m[1]);
  if (m[4] !== undefined) {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? undefined : { date, precision: "time" };
  }
  const month = m[2] === undefined ? 0 : Number(m[2]) - 1;
  const day = m[3] === undefined ? 1 : Number(m[3]);
  const date = new Date(Date.UTC(year, month, day));
  return { date, precision: m[3] !== undefined ? "day" : m[2] !== undefined ? "month" : "year" };
}

/**
 * A time as `Intl.DateTimeFormat` gives it for the locale, as finely as the text names it: a year, a month, a day,
 * or a day and a time. A date without a time is not moved by the reader's time zone.
 */
export function formatTime(text: string, locale: string): string {
  const parsed = parseIso(text);
  if (!parsed) return text;
  switch (parsed.precision) {
    case "year":
      return dateFormat(locale, { year: "numeric", timeZone: "UTC" }).format(parsed.date);
    case "month":
      return dateFormat(locale, { year: "numeric", month: "short", timeZone: "UTC" }).format(parsed.date);
    case "day":
      return dateFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parsed.date);
    case "time":
      return dateFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(parsed.date);
  }
}

/** Whether a value is a figure the chart can draw: a finite number. Anything else is missing. */
export const isFigure = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** One cell of a row as the chart and the table show it, whatever the column's type; a missing figure is shown as nothing. */
export function formatCell(column: Column | undefined, value: unknown, locale: string, sign = false): string {
  if (value === undefined || value === null) return "";
  if (column === undefined) return String(value);
  switch (column.type) {
    case "number":
      // A figure that is not a finite number is missing: it is shown as nothing, never as NaN or as a 0.
      return typeof value === "number" && Number.isFinite(value) ? formatNumber(value, column.unit, locale, sign) : "";
    case "time":
      return typeof value === "string" ? formatTime(value, locale) : String(value);
    case "boolean":
      return value === true ? "\u2713" : value === false ? "" : String(value);
    case "category":
      return String(value);
  }
}
