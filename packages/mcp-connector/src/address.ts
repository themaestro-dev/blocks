import type { ConnectorAddress } from "./types.js";

/** RFC 9728 §3: the protected-resource document sits between the host and the path of the resource it describes. */
export function metadataAddress(address: ConnectorAddress): string {
  const url = new URL(address.url);
  return `${url.origin}${metadataPath(address)}`;
}

/** The path of that document on the address's own host. */
export function metadataPath(address: ConnectorAddress): string {
  return `/.well-known/oauth-protected-resource${new URL(address.url).pathname}`;
}

/** The path the connector answers at. */
export const addressPath = (address: ConnectorAddress): string => new URL(address.url).pathname;

/**
 * Throws, naming the address, unless it is one a token's `aud`, the document's `resource` and the challenge's
 * metadata address can all be one text. So it is given as a client sends it: an http(s) URL with a path, lower-case
 * scheme and host, no default port, no credentials, no query or fragment (not even an empty one), no trailing slash
 * or dot segment. And it names at least one client.
 */
export function checkAddress(address: ConnectorAddress): void {
  const shown = JSON.stringify(address.url);
  let url: URL;
  try {
    url = new URL(address.url);
  } catch {
    throw new Error(`The connector address ${shown} is not a URL.`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error(`The connector address ${shown} is not an http(s) URL.`);
  const canonical = `${url.protocol}//${url.host}${url.pathname}`;
  if (
    address.url !== canonical ||
    url.href !== address.url ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname === "/" ||
    url.pathname.endsWith("/")
  ) {
    throw new Error(
      `The connector address ${shown} is not in canonical form: an http(s) URL with a path, in lower case, with no default port, credentials, query, fragment, trailing slash or dot segment.`,
    );
  }
  if (address.clients.length === 0 || address.clients.some((client) => typeof client !== "string" || client === ""))
    throw new Error(`The connector address ${shown} names no client, and a connector admits only the clients it names.`);
}
