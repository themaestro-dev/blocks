# Adopting @themaestro/mcp-connector

## 1. What it is for

A product gives the people it signs in a connector for their own AI assistant. The block is the server side of
it: the address and its 401, the RFC 9728 sign-in discovery, the admission of a token (this address alone, an
admitted client, a person, the product's own check), the host rule, the protocol and the tool list. The product
supplies only its tools, what each person may reach, its name and its issuer.

It does not register a client at the issuer, offer a tool you did not name, decide what a person may see, hold a
session or change the issuer. From `0.2.0` it holds the catalogue of assistants (each with the vendor's page its
callbacks were read from) and builds the realm's credentials and the clients an address admits; you name which
assistants your product turns on.

## 2. What you need first

- **Node 22 or later**, ESM. A Fastify API for the adapter in the package; another framework calls the core.
- **An issuer** whose tokens carry `iss`, `exp`, `sub`, `prn` (the principal id), `azp` (the client) and an `aud` that
  is the connector's address alone, signed with an asymmetric algorithm, for a public client bound to that one address; and its JWKS address.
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
3. **Mount it at the product's address** with its tools, its admission, its name, its issuer and **its `arrivedHost`**:
   ```ts
   import { registerConnector } from "@themaestro/mcp-connector/fastify";
   const connector = registerConnector(app, { addresses, tools, admit, name, instructions, issuer, jwks, arrivedHost });
   ```
   Creating it throws, naming what is wrong, for a tool that says neither `readOnlyHint` nor `destructiveHint`, for an
   issuer that is not an `https` URL, for algorithms that name `none` or an `HS*`, and for an `arrivedHost` that is
   not a function. **There is no default for `arrivedHost`, and the choice is a security choice:**
   - `gatewayArrivedHost` only behind API Gateway with the Lambda Web Adapter (it trusts `x-amzn-request-context`,
     which only the adapter overwrites); on any other platform a caller sets that header and passes the host rule.
   - `hostHeaderArrivedHost` for a server whose proxy sets `Host` and that cannot be reached except through the
     proxy; it reads `Host` and nothing else.
   The wrong one defeats the host rule. Test it in the product: a request to the server's own address with a forged
   `x-amzn-request-context` or `X-Forwarded-Host` naming the connector's host must be a `404`.
4. **Make the product's own verifier refuse a connector token on every other route.** It MUST, with the helper the
   connector gives: `connector.isConnectorAudience(payload.aud)` is true for a token whose `aud` names a connector
   address, alone or beside another audience, and your verifier then answers 401. Without this step a connector token,
   held in an assistant vendor's cloud, is good on your whole API. Add a test of your own: a token for the address
   is refused on an ordinary route and admitted at the address.
5. **Name the assistants, and seed the realm from the package.** Your product's configuration holds its key (lower-case
   words joined by hyphens: the prefix of every client id) and the keys of the assistants it turns on, never a
   callback or a client id written out. The package builds both from them, for the address (`https`, whole, no
   trailing slash, exactly as a token's `aud` names it):
   ```ts
   import { admittedClients, realmCredentials } from "@themaestro/mcp-connector";
   const turnedOn = { product: "acme", address: "https://api.example.test/v1/mcp/connector", assistants: ["claude-ai"] };
   admittedClients(turnedOn);   // ["acme-claude-ai"]: the connector's `clients`
   realmCredentials(turnedOn);  // [{ id: "acme-claude-ai", name: "Claude, claude.ai connector for acme", grantTypes: ["authorization_code"],
                                //    redirectUris: [...the catalogue's], isConfidential: false, resources: [the address] }]
   ```
   Each credential is a public client, Authorization Code only, with the entry's fixed `https` callbacks, bound to
   the address as its one resource, and no secret. An assistant the catalogue does not hold throws, naming it, so a
   typo stops the seed instead of seeding nothing. The client id is `<product>-<key>`; `name` ends the credential's
   name with the product's key unless you give another (`name: "acme-noord"`).
   - **Seed:** write `realmCredentials(...)` into the realm's seed (the issuer's own format) in a step of your own,
     and write nothing of them by hand. Run it as a dry run first and compare it with what the issuer holds.
   - **Infrastructure:** the file the package ships holds the keys and callbacks, not client ids. Where Terraform (or
     another tool) needs the ids, it builds `<product>-<key>` from the keys your product names, or reads a file your
     seed step writes from `admittedClients`. Pin the package's version in your lock file: a catalogue change reaches
     your realm when you move the pin.
   - **Check:** in a test of your own, compare the seed with `admittedClients` and with the connector's `clients`.
   - **The catalogue itself** takes an entry only when the vendor's own page confirms a fixed callback and a client
     id supplied with no secret (a third party's guide is not enough), and `checkCatalogue` refuses any other.
     An assistant you need that it lacks is a change to this repository, not a callback of yours.
6. **Route the address and its metadata on the product's own domain**, and make sure the edge neither challenges
   nor caches an assistant's calls: a challenge page is not a 401, and the connector then fails to connect. The
   metadata is at `/.well-known/oauth-protected-resource` followed by the address's path, on the address's own host.
7. **Place the screen on a signed-in page** where the person can see and end their connections. It is a later
   package; until it exists, say in the product's own pages where a person ends an assistant's sign-in at the issuer.
8. **The live checks**, once deployed: a 401 with its metadata without a token; the same path on another host a 404;
   a sign-in from one assistant; a read through it; a token for another address refused; a connector token refused on
   an ordinary route of the product; a connection ended.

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
