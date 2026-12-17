# Changelog

All notable changes to this package are written here, newest first. Versions follow
[Semantic Versioning](https://semver.org/).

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
- Not in this version: the catalogue of assistants and the builders of credentials and admitted clients; the
  *Connect your assistant* screen.
