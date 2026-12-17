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
- A tool must say `readOnlyHint` or `destructiveHint`, or creating the connector throws, naming the tool.
- The Fastify adapter, `@themaestro/mcp-connector/fastify`, with `fastify` an optional peer dependency.
- Not in this version: the catalogue of assistants and the builders of credentials and admitted clients; the
  *Connect your assistant* screen.
