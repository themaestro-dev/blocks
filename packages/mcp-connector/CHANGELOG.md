# Changelog

All notable changes to this package are written here, newest first. Versions follow
[Semantic Versioning](https://semver.org/).

## 0.2.0

- The catalogue of assistants, `catalogue.json` at the package's root (shipped in the package, so Terraform can read it
  with `jsondecode(file(...))`): `claude-ai`, each callback with the vendor's page it was read from and the date.
  An entry holds no client id: a product's realm names it, `<product>-<key>`.
- `checkCatalogue`: the rules that refuse an entry without a vendor's page and date, a callback that is not `https`,
  that is loopback, a custom scheme or a pattern, a client that is not public, or any secret.
- `realmCredentials` and `admittedClients`: from a product's key, the connector's address and the keys of the assistants
  turned on, the realm's credentials (public, Authorization Code only, the entry's callbacks, the address as the one
  resource) and the client ids the address admits. An assistant the catalogue does not hold throws, naming it.
  `loadCatalogue` reads the packaged file. The two functions read the packaged catalogue only. A product's key and a
  catalogue key are words joined by single hyphens, and no catalogue key is the end of another's, so two products'
  client ids `<product>-<key>` cannot be the same.

## 0.1.0

The first version.

- The connector's core: a request in, a response out, no web framework. The address and its 401 with
  `resource_metadata`, the RFC 9728 document, the token checked against the issuer's keys with `aud` compared
  whole, `azp` and the kind of principal, the product's admission, JSON-RPC over Streamable HTTP, the tool list
  and its refusals, and `channel` and `client` given to every tool.
- The host rule: an address answers on its own host, as the platform reports it, through an option; the default
  for API Gateway behind the Lambda Web Adapter is `gatewayArrivedHost`.
- `arrivedHost` is required, in the core and in the Fastify adapter, with no default. `gatewayArrivedHost` is for API
  Gateway with the Lambda Web Adapter only, and unsafe elsewhere; `hostHeaderArrivedHost` reads `Host` alone, for a
  server behind a proxy it cannot be reached past.
- The issuer must be a non-empty `https` URL (`http` for localhost only), a token must carry `exp`, and only
  asymmetric signing algorithms are accepted (`algorithms` refuses `none` and `HS*` at creation).
- `connector.isConnectorAudience` is for the product's own verifier, which must refuse a connector token on its other
  routes.
- A tool must say `readOnlyHint` or `destructiveHint`, or creating the connector throws, naming the tool.
- The Fastify adapter, `@themaestro/mcp-connector/fastify`, with `fastify` an optional peer dependency.
- Not in this version: the catalogue of assistants and the builders of credentials and admitted clients (they are in
  0.2.0); the *Connect your assistant* screen.
