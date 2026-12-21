# @themaestro/mcp-connector

A connector for a person's own AI assistant, as a block any product mounts on its API. It does the part that is
dangerous to get wrong, once: the address and its 401, the sign-in discovery, the admission of a token, the host
rule, the protocol and the tool list. A product supplies only its tools, what each person may reach, its name
and its issuer.

It is one of the shared building blocks of the maestro method (see the repository's `README.md`). It holds nothing
of any tenant's or product's: no address, no client id, no tool. The registry scope `@themaestro` is a working
name until the owner has created it.

## Use

```
npm install @themaestro/mcp-connector
```

On Fastify, in one call:

```ts
import Fastify from "fastify";
import { Forbidden, hostHeaderArrivedHost } from "@themaestro/mcp-connector";
import { registerConnector } from "@themaestro/mcp-connector/fastify";

const app = Fastify();

registerConnector(app, {
  addresses: [{ url: "https://app.example.test/v1/mcp/connector", clients: ["acme-claude-ai"] }],
  tools: [
    {
      name: "list_projects",
      title: "List projects",
      description: "Lists the projects the person may see.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      run: ({ person, context }) => projectsOf(context, person.id),
    },
  ],
  admit: async (person) => {
    if (!(await isCustomer(person.id))) throw new Forbidden(`${person.displayName} is not a customer.`);
    return { customer: person.id };
  },
  name: "acme-projects",
  instructions: "The projects of the person who signed in.",
  issuer: "https://id.example.test",
  jwks: "https://id.example.test/.well-known/jwks.json",
  // Required, and chosen by you: see "Choosing `arrivedHost`" below.
  arrivedHost: hostHeaderArrivedHost,
});
```

The core takes a request and returns a response, and imports no web framework. On another framework, call it
yourself:

```ts
import { createConnector, hostHeaderArrivedHost } from "@themaestro/mcp-connector";

const connector = createConnector({ ...options, arrivedHost: hostHeaderArrivedHost });
const answer = await connector.handle({ method, path, headers, body }); // { status, headers, body? }
```

## The options a product gives

Every option is given at mount. Nothing is read from the environment, so an address that moves is only a
different option.

| Option | What it is |
|---|---|
| `addresses` | Each address (`url`, exactly as a token's `aud` names it, in canonical form) and the `clients` it admits (`azp`: one per assistant turned on). An optional `key` is the product's own name for it, given back to its admission, its tools, its name and its instructions. The address answers on its own host. |
| `tools` | Each with a `name`, `title`, `description`, `inputSchema`, `annotations` and `run`. **Each must say `readOnlyHint` or `destructiveHint`**: a tool that says neither (or both) makes creating the connector throw, naming the tool. |
| `admit` | From the verified person and the address to the product's own context, or a refusal by throwing `Forbidden`, whose message is what the 403 says. It runs after the token is admitted and before any tool. |
| `name`, `instructions` | What `initialize` gives: the server name a person sees in their assistant, and the instructions for the assistant's model. Each is a string or a function of the address. The package fixes neither. `version` is optional. |
| `issuer`, `jwks` | The `iss` a token must carry, published as the one `authorization_servers` entry; and its keys, as the address of its JWKS or a key resolver. The issuer is required, and a non-empty `https` URL (`http` only for `localhost`, `127.0.0.1` or `[::1]`, so a test can run), or creating the connector throws. |
| `algorithms` | The signing algorithms a token may use. Default: `RS256`, `PS256`, `ES256`, `EdDSA` and their 384 and 512 forms. `none` and every `HS*` are refused at creation, because a shared secret signs what it verifies. A token must also carry an `exp`. |
| `arrivedHost` | **Required; there is no default, in the core or in the Fastify adapter.** A function from the request to the host it arrived on, as the platform reports it. Choose it with care: see below. |
| `log` | Where a line is logged. The Fastify adapter defaults to the request's own logger. |

### Choosing `arrivedHost`

The host rule is only as good as the host it is given, so the package gives two functions and says when each is right.
The wrong one defeats the rule: a caller then passes it by sending the header the function trusts.

- `gatewayArrivedHost`: **only behind API Gateway with the Lambda Web Adapter.** It reads the gateway's request context
  from `x-amzn-request-context`, which only the adapter overwrites on every invocation, and the `Host` header only where
  there is no context. **It is unsafe anywhere else:** a caller sets that header on any other platform, and with it any
  host.
- `hostHeaderArrivedHost`: for a server whose proxy sets `Host` and that cannot be reached except through that proxy
  (a container behind a load balancer). It reads `Host` and nothing else, never the request context, `X-Forwarded-Host`
  or `Forwarded`. On a server a caller can reach directly, the caller sets `Host`, and the rule does not hold.

Neither reads `X-Forwarded-Host` or `Forwarded`. Another platform is another function you write: `(request) => { source,
host }`, with `source` `request-context` for a host name the platform reports (compared with the address's host name)
or `host-header` for a `host[:port]` (compared with the address's host and port).

What a tool is given (`run(call)`): the `person` (`id`, `subject`, `displayName`, `named`, `claims`), the `context`
the product's admission made, the `address`, `channel: "mcp-connector"`, the `client` from the verified token, the
tool's `name` and its `arguments`. A tool returns plain JSON, or a `ToolContent` for content blocks; a tool that
throws is a result with `isError` carrying the error's message word for word, so write messages for the assistant's model, and throw only messages you are content for the assistant's vendor to hold.

## What it does

For every request on a connector address:

1. **Answers only on the host of the address it was given**, the host the platform says the request arrived on,
   and 404 elsewhere and for an address it does not know, before a token is read. It never reads
   `X-Forwarded-Host` or `Forwarded`.
2. **Answers 401 to every request without a valid token**, `initialize` included, with
   `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource<path>"`, and serves
   that RFC 9728 document: `resource` the address exactly, `authorization_servers` the issuer alone,
   `bearer_methods_supported: ["header"]`.
3. **Admits a token only when all hold**: signed by the issuer's keys and in date; its `aud` is the address
   exactly and nothing else; its `azp` is a client the address admits; it is a person's. Then it asks the product
   (`admit`). The first failure is a 401, the others a 403 that names what is missing.
4. **Speaks Streamable HTTP, stateless, POST, JSON-RPC** (protocol version `2025-06-18`): `initialize`,
   `notifications/initialized`, `tools/list`, `tools/call`. A tool's refusal is a result with `isError`, never a
   protocol error.
5. **Lists and runs only the tools the product named**, each with its title and `readOnlyHint` or
   `destructiveHint`. A call to any other name is refused before anything runs.
6. **Refuses a call that names `channel` or `client` in its arguments**, and gives every tool the person,
   `channel: "mcp-connector"` and the client from the verified token, for the product to record with every write.
7. **Logs a refusal** with its reason and the client, never the token.

**Tokens are read as identity-service writes them:** `sub`, `prn` (the principal id, whose letter `h`, `a` or `w` says
a person, an agent or a workload; a `principal_kind` that contradicts it is a 401), `azp`, and `name`,
`preferred_username` or `email`. A client-credentials grant is never a person's.

## What it never does

- **Register a client.** No dynamic registration and no client ID metadata documents: a client is registered at
  the issuer beforehand, by the product.
- **Offer a tool the product did not name.** A tool added to the product later is not on the connector until the
  product's list names it.
- **Decide what a person may see.** The product's `admit` and its tools do.
- **Hold a session.** It is stateless.
- **Change the issuer.**

## The catalogue of assistants

`catalogue.json` (at the package's root, and shipped) lists the assistants a person can connect: for each, the
name a person sees, that it is a public client, and its callbacks, each with the vendor's own page it was read
from and the date. An entry holds no client id; a product's realm names it, `<product>-<key>`. An entry goes in
only when the vendor's own page confirms a fixed callback and a client id supplied with no secret. `claude-ai`
holds two callbacks: the second is the address Anthropic's support page says the first may move to.

`realmCredentials(options)` builds a product's realm credentials for the assistants it turns on, and
`admittedClients(options)` the client ids its address admits; `checkCatalogue` is the rules the package's own test
holds the file to. See `ADOPT.md`, step 5.

## Not in this version

The *Connect your assistant* screen is a later package.

## What your own verifier must do

1. **Refuse a connector token on every other route of the product.** A token issued for a connector address is good at
   that address alone, and the connector refuses every token that is not issued for its address alone; but your own
   routes are checked by your own verifier, which the connector cannot reach. **It MUST refuse a token whose `aud` names
   a connector address, with `connector.isConnectorAudience(payload.aud)`**, including a token that names one beside an
   audience your routes take. Without it, a token a vendor's cloud holds is good on your whole API with a person's
   authority. `registerConnector` and `createConnector` return the connector for this.

## Checks

`npm test` runs the package's tests with the repository's. They sign tokens with a key they serve as a JWKS, so the
audience, the client and the principal's kind are read from a token as an issuer's are. Examples and tests use the
invented tenant `aannemer-x` and `.example` hosts.

## Release

`CHANGELOG.md` says what changed. A release is the repository's tag `mcp-connector@<version>`, pushed by a person
(see the repository's `README.md`). See `ADOPT.md` to take it in, try it and leave it.
