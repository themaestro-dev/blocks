import type { ErrorObject } from "ajv";
import type { Catalogue } from "./catalogue.js";
import {
  KIND_RULES,
  LIMITS,
  PANEL_KINDS,
  type Column,
  type EncodeRole,
  type PanelKind,
  type QueryDescriptor,
} from "./definition.js";
import { compileParams } from "./params.js";

/** One thing wrong with a definition: where (a JSON Pointer into it, `""` for the whole) and a sentence. */
export interface Fault {
  path: string;
  message: string;
}

export interface Validation {
  ok: boolean;
  faults: Fault[];
}

type Faults = Fault[];

const ID = new RegExp(LIMITS.idPattern);
const CONTROL = /[\p{Cc}\u2028\u2029]/u;
const TOP_KEYS = ["schema", "id", "title", "description", "panels"];
const PANEL_KEYS = ["id", "title", "note", "kind", "query", "encode", "layout"];
const MAX_DEPTH = 32;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const escape = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");
const at = (path: string, key: string | number) => `${path}/${escape(String(key))}`;
const quote = (value: string) => JSON.stringify(value);
const length = (text: string) => [...text].length;

/** Every fault of a list, one to a line, each with its path: the sentence that refuses a definition as a whole. */
export function formatFaults(faults: readonly Fault[]): string {
  return faults.map((f) => `- ${f.path === "" ? "(the definition)" : f.path}: ${f.message}`).join("\n");
}

/**
 * Whether a value is plain data: what JSON holds, and nothing a function, a class or a cycle could carry in.
 * A definition is data, so code in one is refused wherever it sits.
 */
function dataFaults(value: unknown, path: string, faults: Faults, ancestors: unknown[] = []): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) faults.push({ path, message: "A number here is not finite; a definition holds JSON data only." });
    return;
  }
  if (typeof value === "function") {
    faults.push({ path, message: "A function; a definition is data and carries no code." });
    return;
  }
  if (typeof value !== "object") {
    faults.push({ path, message: `A ${value === undefined ? "missing value" : typeof value}; a definition holds JSON data only.` });
    return;
  }
  if (ancestors.includes(value)) {
    faults.push({ path, message: "The definition contains itself; it holds JSON data only." });
    return;
  }
  if (ancestors.length >= MAX_DEPTH) {
    faults.push({ path, message: `Nested more than ${MAX_DEPTH} levels deep; no definition is.` });
    return;
  }
  if (Array.isArray(value)) {
    // A list holds its items and nothing else: no property that is not an index, and no hole.
    for (const key of Object.keys(value))
      if (!(/^(0|[1-9]\d*)$/.test(key) && Number(key) < value.length))
        faults.push({ path: at(path, key), message: "A list holds its items only; a definition never carries a property on a list." });
    for (let index = 0; index < value.length; index++) {
      if (!(index in value)) faults.push({ path: at(path, index), message: "A list with a hole in it; a definition holds JSON data only." });
      else dataFaults(value[index], at(path, index), faults, [...ancestors, value]);
    }
    return;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    faults.push({ path, message: "An object that is not plain data (a class, a Map, a Date); a definition holds JSON data only." });
    return;
  }
  for (const key of Object.keys(value)) dataFaults((value as Record<string, unknown>)[key], at(path, key), faults, [...ancestors, value]);
}

function noOtherKeys(value: Record<string, unknown>, allowed: readonly string[], path: string, faults: Faults, what: string) {
  for (const key of Object.keys(value))
    if (!allowed.includes(key))
      faults.push({
        path: at(path, key),
        message: `${what} has no key ${quote(key)}. It holds only ${allowed.map(quote).join(", ")}; a definition never carries figures, code or markup.`,
      });
}

/** A text: plain, a length in characters, and no control character. */
function text(value: unknown, path: string, faults: Faults, what: string, max: number, optional = false): void {
  if (value === undefined && optional) return;
  if (typeof value !== "string") {
    faults.push({ path, message: `The ${what} is ${value === undefined ? "missing" : "not a text"}.` });
    return;
  }
  if (length(value) < 1) faults.push({ path, message: `The ${what} is empty.` });
  else if (length(value) > max) faults.push({ path, message: `The ${what} is ${length(value)} characters; at most ${max}.` });
  if (CONTROL.test(value)) faults.push({ path, message: `The ${what} has a control character; it is plain text on one line.` });
}

function paramFault(error: ErrorObject, base: string, query: string): Fault {
  const params = error.params as Record<string, unknown>;
  if (error.keyword === "additionalProperties") {
    const name = String(params["additionalProperty"]);
    return { path: at(base, name), message: `The query ${quote(query)} has no parameter ${quote(name)}.` };
  }
  if (error.keyword === "required") {
    const name = String(params["missingProperty"]);
    return { path: at(base, name), message: `The query ${quote(query)} needs the parameter ${quote(name)}.` };
  }
  const where = error.instancePath === "" ? base : base + error.instancePath;
  const name = error.instancePath.split("/").pop();
  const subject = name ? `The parameter ${quote(name.replace(/~1/g, "/").replace(/~0/g, "~"))}` : "The parameters";
  const choices = Array.isArray(params["allowedValues"]) ? `: ${params["allowedValues"].map((v) => JSON.stringify(v)).join(", ")}` : "";
  return { path: where, message: `${subject} ${error.message ?? "is refused by the query's schema"}${choices}.` };
}

function checkParams(params: unknown, path: string, query: QueryDescriptor, faults: Faults) {
  if (params === undefined) params = {};
  if (!isObject(params)) {
    faults.push({ path, message: "The parameters are not an object." });
    return;
  }
  const validate = compileParams(query);
  if (!validate(params)) for (const error of validate.errors ?? []) faults.push(paramFault(error, path, query.name));
}

function checkEncode(kind: PanelKind, encode: unknown, path: string, query: QueryDescriptor | undefined, faults: Faults) {
  if (!isObject(encode)) {
    faults.push({ path, message: encode === undefined ? "The panel says nothing of which columns it draws." : "The encoding is not an object." });
    return;
  }
  const roles = KIND_RULES[kind].roles as Record<string, (typeof KIND_RULES)[PanelKind]["roles"][EncodeRole]>;
  for (const key of Object.keys(encode)) {
    if (!(key in roles))
      faults.push({
        path: at(path, key),
        message: `A ${kind} does not draw ${quote(key)}. It draws ${Object.keys(roles).map(quote).join(", ")}.`,
      });
  }
  const columns = new Map<string, Column>((query?.columns ?? []).map((c) => [c.key, c]));
  for (const [role, rule] of Object.entries(roles)) {
    if (!rule) continue;
    const value = (encode as Record<string, unknown>)[role];
    const where = at(path, role);
    if (value === undefined) {
      if (rule.required) faults.push({ path: where, message: `A ${kind} needs ${quote(role)}: ${rule.draws}.` });
      continue;
    }
    let names: unknown[];
    if (rule.many) {
      if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
        faults.push({ path: where, message: `${quote(role)} is a list of column keys.` });
        continue;
      }
      if (value.length < rule.min || value.length > rule.max) {
        faults.push({
          path: where,
          message: `${quote(role)} names ${value.length} columns; a ${kind} draws ${rule.min === rule.max ? rule.min : `${rule.min} to ${rule.max}`}.`,
        });
      }
      names = value;
    } else {
      if (typeof value !== "string") {
        faults.push({ path: where, message: `${quote(role)} is one column key, as a text.` });
        continue;
      }
      names = [value];
    }
    names.forEach((name, index) => {
      if (!query) return;
      const place = rule.many ? at(where, index) : where;
      const column = columns.get(name as string);
      if (!column) {
        faults.push({ path: place, message: `The query ${quote(query.name)} gives no column ${quote(name as string)}.` });
      } else if (!rule.types.includes(column.type)) {
        faults.push({
          path: place,
          message: `The column ${quote(column.key)} is a ${column.type}; a ${kind} draws ${quote(role)} as ${rule.types.length === 1 ? `a ${rule.types[0]}` : `a ${rule.types.join(" or a ")}`}.`,
        });
      }
    });
  }
}

interface Placed {
  index: number;
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function checkLayout(layout: unknown, path: string, faults: Faults): Omit<Placed, "index" | "id"> | undefined {
  if (!isObject(layout)) {
    faults.push({ path, message: layout === undefined ? "The panel has no place on the grid." : "The layout is not an object." });
    return undefined;
  }
  noOtherKeys(layout, ["x", "y", "w", "h"], path, faults, "A layout");
  let sound = true;
  for (const key of ["x", "y", "w", "h"] as const) {
    const value = layout[key];
    const min = key === "w" || key === "h" ? 1 : 0;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min) {
      faults.push({ path: at(path, key), message: `${quote(key)} is a whole number of at least ${min}.` });
      sound = false;
    }
  }
  if (!sound) return undefined;
  const { x, y, w, h } = layout as { x: number; y: number; w: number; h: number };
  if (x + w > LIMITS.gridColumns) {
    faults.push({ path, message: `The panel runs from column ${x} to ${x + w}; the grid is ${LIMITS.gridColumns} columns wide.` });
    return undefined;
  }
  return { x, y, w, h };
}

function checkPanel(panel: unknown, path: string, catalogue: Catalogue, faults: Faults): { id?: string; place?: Omit<Placed, "index" | "id"> } {
  if (!isObject(panel)) {
    faults.push({ path, message: "A panel is an object." });
    return {};
  }
  noOtherKeys(panel, PANEL_KEYS, path, faults, "A panel");
  const id = panel["id"];
  if (typeof id !== "string" || !ID.test(id))
    faults.push({ path: at(path, "id"), message: "The panel's id is 1 to 64 characters of a to z, 0 to 9 and hyphens." });
  text(panel["title"], at(path, "title"), faults, "panel's title", LIMITS.titleMax);
  text(panel["note"], at(path, "note"), faults, "panel's note", LIMITS.noteMax, true);

  const kind = panel["kind"];
  const kindKnown = typeof kind === "string" && (PANEL_KINDS as readonly string[]).includes(kind);
  if (!kindKnown)
    faults.push({ path: at(path, "kind"), message: `The panel's kind is one of ${PANEL_KINDS.join(", ")}.` });

  let query: QueryDescriptor | undefined;
  const q = panel["query"];
  const qPath = at(path, "query");
  if (!isObject(q)) {
    faults.push({ path: qPath, message: "The panel names no query." });
  } else {
    noOtherKeys(q, ["name", "params"], qPath, faults, "A query reference");
    const name = q["name"];
    if (typeof name !== "string") faults.push({ path: at(qPath, "name"), message: "The query's name is missing." });
    else {
      query = catalogue.get(name);
      if (!query)
        faults.push({ path: at(qPath, "name"), message: `The catalogue holds no query ${quote(name)}. It holds ${catalogue.queries.map((c) => quote(c.name)).join(", ") || "none"}.` });
    }
    if (query) {
      checkParams(q["params"], at(qPath, "params"), query, faults);
      if (kindKnown && query.kinds && !query.kinds.includes(kind as PanelKind))
        faults.push({ path: at(path, "kind"), message: `The query ${quote(query.name)} may be drawn as ${query.kinds.join(", ")}, not as a ${kind}.` });
    } else if (q["params"] !== undefined && !isObject(q["params"])) {
      faults.push({ path: at(qPath, "params"), message: "The parameters are not an object." });
    }
  }

  if (kindKnown) checkEncode(kind as PanelKind, panel["encode"], at(path, "encode"), query, faults);
  else if (!isObject(panel["encode"])) faults.push({ path: at(path, "encode"), message: "The panel says nothing of which columns it draws." });

  const place = checkLayout(panel["layout"], at(path, "layout"), faults);
  return { ...(typeof id === "string" ? { id } : {}), ...(place ? { place } : {}) };
}

/**
 * Reads a definition against a product's catalogue and gives every fault with its path and a sentence, or none.
 * It refuses a key the definition does not name, at any depth; code and anything that is not JSON data; a text too
 * long or with a control character; a repeated id; a query not in the catalogue; parameters its schema refuses; a
 * column the query does not give or of the wrong type for the kind; a kind the query does not allow; a layout
 * outside the grid or over another panel; and a definition over 64 KB.
 */
export function validateDashboard(definition: unknown, catalogue: Catalogue): Validation {
  const faults: Faults = [];
  dataFaults(definition, "", faults);
  if (faults.length === 0) {
    const bytes = new TextEncoder().encode(JSON.stringify(definition)).length;
    if (bytes > LIMITS.bytesMax) faults.push({ path: "", message: `The definition is ${bytes} bytes; at most ${LIMITS.bytesMax} (64 KB).` });
  }
  if (faults.length > 0) return { ok: false, faults };

  if (!isObject(definition)) return { ok: false, faults: [{ path: "", message: "A definition is an object." }] };
  noOtherKeys(definition, TOP_KEYS, "", faults, "A dashboard");
  if (definition["schema"] !== "dashboard/1") faults.push({ path: "/schema", message: 'The schema is "dashboard/1".' });
  const id = definition["id"];
  if (typeof id !== "string" || !ID.test(id))
    faults.push({ path: "/id", message: "The dashboard's id is 1 to 64 characters of a to z, 0 to 9 and hyphens." });
  text(definition["title"], "/title", faults, "dashboard's title", LIMITS.titleMax);
  text(definition["description"], "/description", faults, "dashboard's description", LIMITS.descriptionMax, true);

  const panels = definition["panels"];
  if (!Array.isArray(panels)) {
    faults.push({ path: "/panels", message: "The dashboard's panels are a list." });
  } else {
    if (panels.length < LIMITS.panelsMin || panels.length > LIMITS.panelsMax)
      faults.push({ path: "/panels", message: `The dashboard has ${panels.length} panels; it has ${LIMITS.panelsMin} to ${LIMITS.panelsMax}.` });
    const seen = new Map<string, number>();
    const placed: Placed[] = [];
    panels.forEach((panel, index) => {
      const checked = checkPanel(panel, at("/panels", index), catalogue, faults);
      if (checked.id !== undefined) {
        const first = seen.get(checked.id);
        if (first !== undefined)
          faults.push({ path: `/panels/${index}/id`, message: `The id ${quote(checked.id)} is also panel ${first}'s; each id is used once.` });
        else seen.set(checked.id, index);
      }
      if (checked.place) {
        for (const other of placed) {
          const p = checked.place;
          if (p.x < other.x + other.w && other.x < p.x + p.w && p.y < other.y + other.h && other.y < p.y + p.h) {
            faults.push({
              path: `/panels/${index}/layout`,
              message: `The panel overlaps panel ${other.index}${other.id ? ` (${quote(other.id)})` : ""}; panels do not overlap.`,
            });
            break;
          }
        }
        placed.push({ index, id: checked.id ?? "", ...checked.place });
      }
    });
  }
  return { ok: faults.length === 0, faults };
}
