# Adopting @themaestro/mcp-connector

## 1. What it is for

A product gives the people it signs in a connector for their own AI assistant. The block is the server side of
it: the address and its 401, the RFC 9728 sign-in discovery, the admission of a token (this address alone, an
admitted client, a person, the product's own check), the host rule, the protocol and the tool list. The product
supplies only its tools, what each person may reach, its name and its issuer.

It does not register a client, offer a tool you did not name, decide what a person may see, hold a session or
change the issuer. In `0.1.0` it holds no catalogue of assistants and builds no realm credentials: you name the
clients yourself.

## 2. What you need first

- **Node 22 or later**, ESM. A Fastify API for the adapter in the package; another framework calls the core.
- **An issuer** whose tokens carry `iss`, `sub`, `prn` (the principal id), `azp` (the client) and an `aud` that
  is the connector's address alone, for a public client bound to that one address; and its JWKS address.
- **A decision of the product's on its tools**, written or cited (step 1 below).
- **Nothing secret.** The block holds no secret and reads nothing from the environment: every option is given at
  mount. Where the product keeps the issuer's address or the list of clients is its own configuration.

## 3. How to take it in

1. **Write the product's decision on its tools**, or cite the one that exists: which tools, and for each whether it
   only reads. Whatever else you decide, hold to these: nothing that is a person's own act alone (a decision, a
   consent, an approval); nothing that cannot be undone; nothing that opens to others what was the person's; and
   nothing added by default. The assistant's model holds the person's token in a vendor's cloud.
2. **Add the package, pinned in the product's lock file.**
   ```
   npm install --save-exact @themaestro/mcp-connector
   ```
3. **Mount it at the product's address** with its tools, its admission and its name:
   ```ts
   import { registerConnector } from "@themaestro/mcp-connector/fastify";
   registerConnector(app, { addresses, tools, admit, name, instructions, issuer, jwks });
   ```
   Creating it throws, naming the tool, for a tool that says neither `readOnlyHint` nor `destructiveHint`.
   Make your own verifier refuse a token whose `aud` names a connector address
   (`connector.isConnectorAudience`), on every route that is not a connector's.
4. **Name the address and the assistants in the product's configuration, and register the clients at the issuer**
   before anyone signs in: one public client per assistant, Authorization Code only, that assistant's fixed
   `https` callbacks, bound to the address as its one resource, no secret. The client ids you name in `clients`
   are those. Check the issuer's seed against the clients the address admits in a test of your own.
5. **Route the address and its metadata on the product's own domain**, and make sure the edge neither challenges
   nor caches an assistant's calls: a challenge page is not a 401, and the connector then fails to connect. The
   metadata is at `/.well-known/oauth-protected-resource` followed by the address's path, on the address's own host.
6. **Place the screen on a signed-in page** where the person can see and end their connections. It is a later
   package; until it exists, say in the product's own pages where a person ends an assistant's sign-in at the issuer.
7. **The live checks**, once deployed: a 401 with its metadata without a token; a sign-in from one assistant; a read
   through it; a token for another address refused; a connection ended.

## 4. How to try it

Before you rely on it, run the package's own tests (`npm test` in the repository), then on your product: start it
locally with an issuer you control, and call the address with `curl`.

- No token: `curl -i -X POST <address> -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"initialize"}'`
  answers `401` and a `www-authenticate` header naming the metadata address.
- `curl <metadata address>` answers `resource`, `authorization_servers` and `bearer_methods_supported`.
- With a token issued for the address: `tools/list` lists exactly the tools you named.
- On another host, the same path is a `404`.

## 5. How to leave it

Remove `registerConnector` (or `createConnector`) and the package from the product: the address and its metadata
stop answering, and nothing else of the product changes, because the block holds no state, no session and no
data. Remove the clients at the issuer, which ends their sign-ins at their next refresh, and take the connector
out of each assistant. What you keep is yours: your tools, your admission and your decision.
