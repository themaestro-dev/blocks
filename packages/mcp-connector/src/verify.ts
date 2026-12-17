import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { Unauthenticated } from "./errors.js";

/** What a verified token says, read the way identity-service's tokens are written. */
export interface VerifiedToken {
  /** The principal id, `prn`. */
  prn: string;
  subject: string;
  displayName: string;
  named: boolean;
  /** `human`, `agent` or `service`: the kind the principal id's letter says. */
  kind: "human" | "agent" | "service";
  /** The client the token was issued to, its `azp`. */
  client?: string;
  claims: JWTPayload;
}

export interface Verifier {
  /** Verifies a bearer token for one address: signed by the issuer's keys, in date, issued for that address alone. */
  verify(token: string, resource: string): Promise<VerifiedToken>;
}

const PRINCIPAL_ID = /^prn-([haw])-[a-z0-9][a-z0-9._-]{0,62}$/;

/** The signing algorithms a token may use unless the product names others: the asymmetric ones. */
export const DEFAULT_ALGORITHMS: readonly string[] = [
  "RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512", "EdDSA",
];

/** Throws unless the algorithms are a non-empty list with no `none` and no `HS*`. */
export function checkAlgorithms(algorithms: readonly string[]): void {
  if (!Array.isArray(algorithms) || algorithms.length === 0)
    throw new Error("The connector's `algorithms` is a non-empty list of signing algorithms.");
  for (const algorithm of algorithms) {
    if (typeof algorithm !== "string" || /^(none|hs)/i.test(algorithm))
      throw new Error(
        `The connector's \`algorithms\` names ${JSON.stringify(algorithm)}: \`none\` and the HS* algorithms are refused, because a shared secret signs what it verifies.`,
      );
  }
}

export function createVerifier(
  issuer: string,
  jwks: string | URL | JWTVerifyGetKey,
  algorithms: readonly string[] = DEFAULT_ALGORITHMS,
): Verifier {
  const keys: JWTVerifyGetKey = typeof jwks === "function" ? jwks : createRemoteJWKSet(new URL(jwks));
  return {
    async verify(token, resource) {
      let payload: JWTPayload;
      try {
        ({ payload } = await jwtVerify(token, keys, { issuer, audience: resource, algorithms: [...algorithms], requiredClaims: ["exp"] }));
      } catch (error) {
        throw new Unauthenticated(`Token rejected: ${(error as Error).message}`);
      }
      // Exact, not "includes": a token good here is good for this address alone, and one that names the address
      // beside another audience is good nowhere (its other audience would admit it elsewhere, with a connector's
      // authority).
      const issuedFor = typeof payload.aud === "string" ? [payload.aud] : (payload.aud ?? []);
      if (issuedFor.length !== 1 || issuedFor[0] !== resource)
        throw new Unauthenticated(`Token is not issued for \`${resource}\` alone.`);

      const subject = claimString(payload, "sub");
      if (!subject) throw new Unauthenticated("Token carries no subject.");
      const prn = claimString(payload, "prn");
      if (!prn) throw new Unauthenticated("Token carries no `prn` claim, and a connector names people by it.");
      const letter = PRINCIPAL_ID.exec(prn)?.[1];
      if (!letter) throw new Unauthenticated(`Token's \`prn\` (\`${prn}\`) is not a principal id.`);
      const kind = letter === "h" ? "human" : letter === "a" ? "agent" : "service";
      const declared = claimString(payload, "principal_kind");
      if (declared !== undefined && declaredKind(declared) !== kind)
        throw new Unauthenticated(`Token's \`prn\` (\`${prn}\`) names ${article(kind)} ${kind}, and its \`principal_kind\` says ${declared}.`);
      const grant = claimString(payload, "gty") ?? claimString(payload, "grant_type");
      // A client-credentials grant has no end user, so it is never a person's, whatever the id says.
      const effective = grant === "client_credentials" && kind === "human" ? "service" : kind;

      const name = claimString(payload, "name") ?? claimString(payload, "preferred_username");
      const client = claimString(payload, "azp");
      return {
        prn,
        subject,
        displayName: name ?? claimString(payload, "email") ?? subject,
        named: name !== undefined,
        kind: effective,
        ...(client !== undefined ? { client } : {}),
        claims: payload,
      };
    },
  };
}

const article = (word: string): string => (/^[aeiou]/.test(word) ? "an" : "a");

function declaredKind(declared: string): "human" | "agent" | "service" | undefined {
  if (declared === "human" || declared === "agent" || declared === "service") return declared;
  return declared === "workload" ? "service" : undefined;
}

function claimString(payload: JWTPayload, key: string): string | undefined {
  const value = payload[key];
  return typeof value === "string" ? value : undefined;
}
