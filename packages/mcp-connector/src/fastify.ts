/**
 * The Fastify adapter: routes for each address of a connector and for its metadata, handed to the core. It is a
 * separate entry point, `@themaestro/mcp-connector/fastify`, and `fastify` is an optional peer dependency, so a
 * product on another framework never loads it.
 */

import type { FastifyInstance, FastifyRequest } from "fastify";
import { addressPath, metadataPath } from "./address.js";
import { createConnector } from "./core.js";
import type { Connector, ConnectorOptions, ConnectorRequest, Logger } from "./types.js";

/**
 * The core's options, with `arrivedHost` required as it is there: there is no default, because choosing it is choosing
 * whether the host rule holds. `gatewayArrivedHost` is right only behind API Gateway with the Lambda Web Adapter;
 * `hostHeaderArrivedHost` only where a proxy sets `Host` and the server cannot be reached past it. `log` defaults to the
 * request's own logger, so a line carries its request id.
 */
export type FastifyConnectorOptions<Context> = ConnectorOptions<Context>;

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const requestLog =
  (request: FastifyRequest): Logger =>
  ({ level, ...entry }) =>
    request.log[level](entry);

/**
 * Creates the connector and mounts it: a route for each address and for its metadata, on every method, so the core
 * answers each of them (the core's answer for a method it has no route for is its 404). Returns the connector, so a
 * product can ask {@link Connector.isConnectorAudience} of its own verifier.
 */
export function registerConnector<Context = unknown>(
  app: FastifyInstance,
  options: FastifyConnectorOptions<Context>,
): Connector {
  const { log } = options;
  const connector = createConnector<Context>(options);
  const paths = new Set(connector.addresses.flatMap((address) => [addressPath(address), metadataPath(address)]));
  for (const url of paths) {
    app.route({
      method: [...METHODS],
      url,
      handler: async (request, reply) => {
        const connectorRequest: ConnectorRequest = {
          method: request.method,
          path: request.url.split("?")[0] ?? request.url,
          headers: request.headers,
          body: request.body,
        };
        const answer = await connector.handle(connectorRequest, { log: log ?? requestLog(request) });
        reply.code(answer.status);
        for (const [name, value] of Object.entries(answer.headers)) reply.header(name, value);
        return answer.body === undefined ? reply.send() : reply.send(answer.body);
      },
    });
  }
  return connector;
}
