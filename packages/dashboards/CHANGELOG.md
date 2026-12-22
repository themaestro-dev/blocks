# Changelog

All notable changes to this package are written here, newest first. Versions follow
[Semantic Versioning](https://semver.org/).

## 0.1.0 (unreleased)

The first version.

- The definition of a dashboard (`dashboard/1`) and its types, from the subpath
  `@themaestro/dashboards/definition`, which imports nothing: `Dashboard`, `Panel`, `PanelKind`, `Encode`, `Layout`,
  `QueryDescriptor` and `Column`, the eight kinds (`line`, `bar`, `stacked_bar`, `bar_reference`, `band`,
  `waterfall`, `sankey`, `tile`) and the columns each draws, as data (`KIND_RULES`), and the limits (`LIMITS`).
- The definition's JSON Schema, `dashboardSchema`, from the root, with `additionalProperties: false` at every level.
- `defineCatalogue`: a product's catalogue of queries. It throws, naming the query, for a name outside
  `[a-z][a-z0-9_.]*`, a name given twice, a column without a type, or a parameters schema that is not an object of
  scalar properties.
- `validateDashboard(definition, catalogue)`: every fault with its path (a JSON Pointer) and a sentence, or none. It
  refuses a key the definition does not name at any depth, anything that is not JSON data, a text too long or with a
  control character, a repeated id, a query the catalogue does not hold, parameters the query's own schema refuses
  (checked with Ajv), a column the query does not give or of the wrong type for the kind, a kind the query does not
  allow, a layout outside the 12-column grid or over another panel, more than 24 panels and a definition over 64 KB.
- `resolveDashboard(definition, catalogue, context)`: runs each panel's query once with the reader's own context and
  the panel's parameters, concurrently, and gives each panel in the definition's order with its columns and rows, or
  with its own error. The rows are checked against the columns the query declared (a time is an ISO 8601 string, a
  number a finite number, a category a string, a boolean a boolean; no key the query did not declare; at most 5,000
  rows), and a query that throws gives its message as that panel's error and stops no other panel. A definition
  `validateDashboard` refuses runs no query and throws `InvalidDashboard`, naming the faults.
- `Query<Context>`: a product's query, `QueryDescriptor` with `run(context, params)`, generic over the product's context.
- `dashboardTools({ catalogue, store })`: four tools in the shape `@themaestro/mcp-connector` takes, which the package
  does not depend on at run time (it is a development dependency, for a test): `list_dashboard_queries`,
  `list_dashboards`, `read_dashboard` (the current version, or `version`, with the current `revision`) and
  `save_dashboard` (validates, then saves a new version over the `revision` read; a stale revision is refused with the
  current one, and the faults of a definition are refused as one message listing each by its path). The three reads say
  `readOnlyHint`, `save_dashboard` says `destructiveHint: false`. No tool runs a query, returns a row or deletes.
- `DashboardStore<Context>`, the contract a product keeps (`list`, `get`, `save`), with `StaleRevision` and
  `NotFound`, and `memoryStore()` for tests and examples, never for production.
