import type { ArrivedHost, ConnectorAddress, ConnectorRequest } from "./types.js";

/**
 * The host a request arrived on, for API Gateway behind the Lambda Web Adapter, and **only there**: never
 * `X-Forwarded-Host`, which a proxy may rewrite and a caller may set, and never `Forwarded`.
 *
 * **Unsafe anywhere else.** It trusts `x-amzn-request-context`, which only the Lambda Web Adapter overwrites on every
 * invocation. On any other platform (a container behind a proxy) a caller sets that header, and with it any host,
 * and passes the host rule. Use {@link hostHeaderArrivedHost} there.
 *
 * Behind API Gateway the adapter hands the server the gateway's request context as JSON in the
 * `x-amzn-request-context` header, setting it afresh on every invocation, so a caller's own copy never reaches
 * the server; `domainName` in it is the host the gateway answered for. Where there is no such header (a local
 * run, a test) the `Host` header is read. A context that is there but has no readable `domainName` yields no
 * host, so it matches nothing, and `Host` is not read in its place.
 */
export function gatewayArrivedHost(request: Pick<ConnectorRequest, "headers">): ArrivedHost {
  const context = request.headers["x-amzn-request-context"];
  if (context !== undefined) {
    try {
      const text = Array.isArray(context) ? context[0] : context;
      const domain = (JSON.parse(text ?? "") as { domainName?: unknown } | null)?.domainName;
      return typeof domain === "string" && domain !== ""
        ? { source: "request-context", host: domain.toLowerCase() }
        : { source: "request-context" };
    } catch {
      return { source: "request-context" };
    }
  }
  const host = request.headers["host"];
  const value = Array.isArray(host) ? host[0] : host;
  return { source: "host-header", ...(typeof value === "string" && value !== "" ? { host: value } : {}) };
}

/**
 * The host a request arrived on, read from the `Host` header alone: for a server whose proxy sets `Host` and that
 * cannot be reached except through that proxy. It never reads the request context, `X-Forwarded-Host` or
 * `Forwarded`. A server a caller can reach directly lets the caller set `Host`, and then the host rule does not hold:
 * use the platform's own account of the host where there is one.
 */
export function hostHeaderArrivedHost(request: Pick<ConnectorRequest, "headers">): ArrivedHost {
  const host = request.headers["host"];
  const value = Array.isArray(host) ? host[0] : host;
  return { source: "host-header", ...(typeof value === "string" && value !== "" ? { host: value } : {}) };
}

/**
 * Whether a request arrived on the host of the address. A platform's domain name has no port, so it is compared
 * with the address's host name; a `Host` header carries the port where there is one, so it is compared with the
 * address's host, a default port left out on both sides.
 */
export function arrivedAtAddress(arrived: ArrivedHost, address: ConnectorAddress): boolean {
  if (arrived.host === undefined) return false;
  const url = new URL(address.url);
  if (arrived.source === "request-context") return arrived.host === url.hostname;
  // A host and a port, nothing a URL parser would read past: no path, userinfo, query or space.
  if (!/^[a-z0-9.\-:[\]]+$/i.test(arrived.host)) return false;
  try {
    return new URL(`${url.protocol}//${arrived.host}`).host === url.host;
  } catch {
    return false;
  }
}
