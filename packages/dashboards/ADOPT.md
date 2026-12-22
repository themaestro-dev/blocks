# Adopting @themaestro/dashboards

## 1. What it is for

A dashboard is a stored definition: which of a product's own queries each panel draws, as which kind, from which
columns, and where. This block holds that definition, its validation against the product's catalogue of queries, the
running of each panel's query, and the tools an assistant composes a dashboard with. It computes no figure, and a
definition never carries figures, code or markup.

It does not draw anything (that is `@themaestro/charts`), decide who may see a dashboard or a figure, or hold state.

## 2. What you need first

- **Node 22 or later**, ESM.
- **A catalogue of queries:** the figures your product offers, each with a name, a title, a description for a person
  and an assistant, the schema of its parameters, its columns and its `run`. A query reads only what the reader may see.
- Nothing secret. The block reads nothing from the environment.

## 3. How to take it in

The steps follow ADR-0091 §6.

1. **Write your catalogue of queries**, or cite the decision that says which figures the product offers. Each query has a
   `name` (`[a-z][a-z0-9_.]*`), a `title` and a `description` a person and an assistant can read, `params` (a JSON Schema
   of an object whose properties are strings, numbers, booleans or enumerations), `columns` (each a `key`, a `title`,
   a `type` of `time`, `category`, `number` or `boolean`, and for a number its `unit`: a currency code, `percent`,
   `count` or your own word), optionally the `kinds` it may be drawn as, and `run(context, params)`, which returns the
   rows. **A query reads only what the reader may see**: it runs with the reader's own context, and a query that would
   show one person another's figures is the product's defect, not the block's. Any figure a panel draws is a column
   here: a rolling mean, a total, a reference or a band's edges are columns your query gives; the block computes nothing.
   ```ts
   import { defineCatalogue, type Query } from "@themaestro/dashboards";
   const catalogue = defineCatalogue<Query<Context>>([
     {
       name: "ledger.by_period", title: "Ledger by period", description: "Money in and out per period.",
       params: { type: "object", properties: { last: { type: "integer", minimum: 1, maximum: 60 } }, required: ["last"] },
       columns: [
         { key: "period", title: "Period", type: "time" },
         { key: "in", title: "In", type: "number", unit: "EUR" },
         { key: "out", title: "Out", type: "number", unit: "EUR" },
       ],
       run: (context, { last }) => readLedger(context, Number(last)),
     },
   ]);
   ```
2. **Add the package, pinned in your lock file**: `npm install --save-exact @themaestro/dashboards`.
3. **Give the store, and mount the tools on your MCP surface, or leave them out.**
   - **The store** is three functions over your own context (`DashboardStore<Context>`): `list`, `get` (the current
     version or an earlier one) and `save` (a new version over the revision read, with who saved it: the person,
     `channel` and `client` of the call). Keep the earlier versions. A stale revision throws `StaleRevision`; a store
     throws sentences an assistant may read, because what it throws reaches the assistant's model as the message of an
     error. `memoryStore()` is for tests and examples, never for production.
   - **What your product supplies:** the catalogue, the store, and the context: whatever your own sign-in (or the
     connector's `admit`) gives for the person, which the block passes to the store and to every query and decides
     nothing with.
   - **The four tools,** `dashboardTools({ catalogue, store })`: `list_dashboard_queries`, `list_dashboards`,
     `read_dashboard` and `save_dashboard`, each a plain object in the shape `@themaestro/mcp-connector` takes.
     **What the block refuses:** a definition with a key its schema does not name, a figure, code or markup, a text
     too long or with control characters, a query not in the catalogue, parameters its schema refuses, a column of the
     wrong type for the kind, a layout outside the grid or overlapping, and a save over a stale revision.
     **No tool returns a figure** (none runs a query; the person reads the figures in the product) **and no tool
     deletes** (an earlier version saved again undoes a save).
   - **Mount them on `@themaestro/mcp-connector`,** beside your own tools, in the connector's `tools` option (its
     `ADOPT.md` says how the connector is mounted):
     ```ts
     tools: [...yourTools, ...dashboardTools({ catalogue, store })],
     ```
     Or call them from **your own MCP server**: each tool has `name`, `title`, `description`, `inputSchema`,
     `annotations` and `run(call)`, where the call carries `person`, your `context`, `channel`, `client` and `arguments`.
     Decide first, in your own decision on your tools, that saving a dashboard is an act the assistant may take for
     the person (it is not destructive, and an earlier version undoes it).
4. **Resolve a dashboard on the server, with the reader's own context**, and hand the resolved dashboard to the page:
   `resolveDashboard(definition, catalogue, context)` runs each panel's query and checks its rows against the columns it
   declared. One panel's failure is that panel's own `error`; it stops no other. A definition that
   `validateDashboard(definition, catalogue)` refuses (it gives every fault with its path and a sentence, or none) runs
   no query: `resolveDashboard` throws `InvalidDashboard`.
5. **Name your tokens and give the locale,** in `@themaestro/charts`: its `<ChartTheme tokens>` names the custom
   properties your product already has, and `locale` is given, never guessed (its `ADOPT.md`, step 5). A product that
   draws nothing, or draws its own way, leaves this step out.
6. **The checks, in your product:** a definition with a figure or an unknown key is refused; a stale save is refused
   with the current revision; a query runs in the reader's scope alone (a test of your own: two people, two scopes);
   and, with the charts, the same page in light and dark and the table read by a screen reader.

## 4. How to try it

Run the package's own tests (`npm test` in the repository), then the example: `npm ci && npm run example` builds
`examples/dashboards/dist/index.html`, a static page that saves an example dashboard through the four tools, resolves it
against an invented catalogue of a company called `acme`, and draws it with `@themaestro/charts`, with every kind, in
light and dark. In your product: save a definition with `memoryStore()`, read it back, and resolve it with a catalogue of
two queries before you write the real store.

## 5. How to leave it

Remove `dashboardTools` from your MCP surface, and the package from the product. What the block holds is a function
over your data: it keeps no state, no session and nothing of its own. The dashboards your store holds are plain
definitions (JSON) that stay in your own table; keep them or delete them as you would any of your own rows. What you
keep is yours: your catalogue, your store and your decision on your tools.
