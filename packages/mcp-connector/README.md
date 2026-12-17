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
import { Forbidden } from "@themaestro/mcp-connector";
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
});
```

The core takes a request and returns a response, and imports no web framework. On another framework, call it
yourself:

```ts
import { createConnector, gatewayArrivedHost } from "@themaestro/mcp-connector";

const connector = createConnector({ ...options, arrivedHost: gatewayArrivedHost });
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
| `issuer`, `jwks` | The `iss` a token must carry, published as the one `authorization_servers` entry; and its keys, as the address of its JWKS or a key resolver. |
| `arrivedHost` | A function from the request to the host it arrived on, as the platform reports it. The Fastify adapter's default is API Gateway's request context as the Lambda Web Adapter passes it (`x-amzn-request-context`, its `domainName`), and the `Host` header only where there is none. `gatewayArrivedHost` is that default, exported. |
| `log` | Where a line is logged. The Fastify adapter defaults to the request's own logger. |

What a tool is given (`run(call)`): the `person` (`id`, `subject`, `displayName`, `named`, `claims`), the `context`
the product's admission made, the `address`, `channel: "mcp-connector"`, the `client` from the verified token, the
tool's `name` and its `arguments`. A tool returns plain JSON, or a `ToolContent` for content blocks; a tool that
throws is a result with `isError` carrying the error's message, so write messages for the assistant's model.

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

## Not in this version

The catalogue of assistants, with the credentials for a realm's seed and the clients an address admits built from
it, and the *Connect your assistant* screen, are later versions and a later package.

## Where it goes wrong, and what to do

A token issued for a connector address is good at that address alone. Your own verifier must refuse such a token on
every route that is not a connector's: `connector.isConnectorAudience(token.aud)` says whether an `aud` names one.
The connector itself refuses every token that is not issued for its address alone.

## Checks

`npm test` runs the package's tests with the repository's. They sign tokens with a key they serve as a JWKS, so the
audience, the client and the principal's kind are read from a token as an issuer's are. Examples and tests use the
invented tenant `aannemer-x` and `.example` hosts.

## Release

`CHANGELOG.md` says what changed. A release is the repository's tag `mcp-connector@<version>`, pushed by a person
(see the repository's `README.md`). See `ADOPT.md` to take it in, try it and leave it.
