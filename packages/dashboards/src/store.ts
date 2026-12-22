import type { Dashboard } from "./definition.js";

/** Who saved a version, as the call that saved it says: the person, how the call arrived, and which assistant. */
export interface SavedBy {
  person: { id: string; displayName: string };
  channel: string;
  client: string;
}

/** One version of a dashboard, with the revision it is read under. */
export interface StoredDashboard {
  id: string;
  /** Which save this is: 1 for the first, then one more for each. Earlier versions are kept. */
  version: number;
  /** The dashboard's current revision: the one a save is made over, whichever version was read. */
  revision: number;
  definition: Dashboard;
  /** When this version was saved, an ISO 8601 string. */
  savedAt: string;
  savedBy: SavedBy;
}

/** A dashboard as `list` gives it: its current version, in brief. */
export interface DashboardSummary {
  id: string;
  title: string;
  revision: number;
  savedAt: string;
  savedBy: SavedBy;
  panels: number;
}

/** What a save gives back. */
export interface SaveResult {
  id: string;
  version: number;
  revision: number;
}

/** Thrown by `save` when the revision it was made over is not the current one, or a dashboard exists and none was given. */
export class StaleRevision extends Error {
  constructor(
    readonly id: string,
    /** The revision the save was made over, or `undefined` where none was given. */
    readonly given: number | undefined,
    /** The dashboard's current revision. */
    readonly current: number,
  ) {
    super(
      given === undefined
        ? `The dashboard "${id}" already exists, at revision ${current}. Read it with read_dashboard and save over its revision, ${current}.`
        : `The dashboard "${id}" is at revision ${current}, not ${given}: someone saved it since you read it. Nothing was saved. Read it again with read_dashboard and save over revision ${current}.`,
    );
    this.name = "StaleRevision";
  }
}

/** Thrown by `get`, and by `save` over a revision of a dashboard that does not exist. */
export class NotFound extends Error {
  constructor(
    readonly id: string,
    readonly version?: number,
  ) {
    super(
      version === undefined
        ? `There is no dashboard "${id}" that you may see. list_dashboards gives the ones there are.`
        : `The dashboard "${id}" has no version ${version}.`,
    );
    this.name = "NotFound";
  }
}

/**
 * What the product keeps: three functions over the product's own context. Which dashboards a context may see is the
 * store's to decide; the package decides nothing with it. A save is atomic: it is made over the revision read or it
 * throws {@link StaleRevision}, and it keeps the earlier versions. What a store throws other than these two reaches
 * the assistant as the message of an error, so a store throws a sentence it is content for the assistant to read.
 */
export interface DashboardStore<Context> {
  list(context: Context): DashboardSummary[] | Promise<DashboardSummary[]>;
  /** The dashboard at its current version, or at `version`. Throws {@link NotFound}. */
  get(context: Context, id: string, version?: number): StoredDashboard | Promise<StoredDashboard>;
  /**
   * Saves a validated definition as a new version over `revision` (none for a dashboard that does not exist yet).
   * Throws {@link StaleRevision} for any other revision, and {@link NotFound} for a revision of a dashboard that does not exist.
   */
  save(
    context: Context,
    definition: Dashboard,
    options: { revision?: number; by: SavedBy },
  ): SaveResult | Promise<SaveResult>;
}

/**
 * A store in memory, **for tests and examples, never for production**: it keeps nothing past the process, and it
 * is as private as `scope` makes it. `scope` names whose dashboards a context sees. The default is the context
 * itself where it is a string, else its JSON text: two contexts whose JSON is the same share one scope, including
 * contexts that differ only in what JSON leaves out (a function, an `undefined` field), and `undefined` or a
 * function as a context is the scope `""`. Give `scope` where a context holds more than its JSON says.
 */
export function memoryStore<Context = string>(
  options: { scope?: (context: Context) => string; now?: () => Date } = {},
): DashboardStore<Context> {
  const scopeOf =
    options.scope ?? ((context: Context) => (typeof context === "string" ? context : (JSON.stringify(context) ?? "")));
  const now = options.now ?? (() => new Date());
  const scopes = new Map<string, Map<string, StoredDashboard[]>>();
  const dashboardsOf = (context: Context) => {
    const key = scopeOf(context);
    let dashboards = scopes.get(key);
    if (!dashboards) scopes.set(key, (dashboards = new Map()));
    return dashboards;
  };
  const read = (versions: StoredDashboard[], index: number): StoredDashboard =>
    structuredClone({ ...versions[index]!, revision: versions.length });

  return {
    async list(context) {
      return [...dashboardsOf(context).entries()].map(([id, versions]) => {
        const current = versions[versions.length - 1]!;
        return {
          id,
          title: current.definition.title,
          revision: versions.length,
          savedAt: current.savedAt,
          savedBy: structuredClone(current.savedBy),
          panels: current.definition.panels.length,
        };
      });
    },
    async get(context, id, version) {
      const versions = dashboardsOf(context).get(id);
      if (!versions) throw new NotFound(id);
      if (version === undefined) return read(versions, versions.length - 1);
      if (!Number.isInteger(version) || version < 1 || version > versions.length) throw new NotFound(id, version);
      return read(versions, version - 1);
    },
    async save(context, definition, { revision, by }) {
      const dashboards = dashboardsOf(context);
      const versions = dashboards.get(definition.id);
      if (!versions) {
        if (revision !== undefined) throw new NotFound(definition.id);
      } else if (revision !== versions.length) {
        throw new StaleRevision(definition.id, revision, versions.length);
      }
      const kept = versions ?? [];
      const version = kept.length + 1;
      kept.push({
        id: definition.id,
        version,
        revision: version,
        definition: structuredClone(definition),
        savedAt: now().toISOString(),
        savedBy: structuredClone(by),
      });
      dashboards.set(definition.id, kept);
      return { id: definition.id, version, revision: version };
    },
  };
}
