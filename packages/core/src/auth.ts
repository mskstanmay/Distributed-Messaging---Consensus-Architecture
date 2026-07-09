import { createHmac, randomUUID } from "node:crypto";
import { AuthenticationError } from "./errors";
import { TokenClaims } from "./domain";

function encodeBase64Url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

function decodeBase64Url<T>(value: string): T {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T;
}

export function issueToken(input: {
  subject: string;
  roles?: string[];
  scopes?: string[];
  ttlSeconds?: number;
}): TokenClaims {
  const now = Math.floor(Date.now() / 1000);
  return {
    sub: input.subject,
    roles: input.roles ?? ["operator"],
    scopes: input.scopes ?? ["topics:read", "messages:read"],
    jti: randomUUID(),
    iat: now,
    exp: now + Math.max(60, input.ttlSeconds ?? 3600),
  };
}

export function signToken(claims: TokenClaims, secret: string): string {
  const header = encodeBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = encodeBase64Url(JSON.stringify(claims));
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string, secret: string): TokenClaims {
  const [header, body, signature] = token.split(".");
  if (!header || !body || !signature) {
    throw new AuthenticationError("Malformed bearer token.");
  }

  const expected = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  if (expected !== signature) {
    throw new AuthenticationError("JWT signature mismatch.");
  }

  const claims = decodeBase64Url<TokenClaims>(body);
  if (claims.exp < Math.floor(Date.now() / 1000)) {
    throw new AuthenticationError("JWT token expired.");
  }

  return claims;
}
