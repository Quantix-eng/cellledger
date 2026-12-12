// Admin session token: a signed (not encrypted) expiry, HMAC-SHA256 with SESSION_SECRET.
// Web Crypto only, so the same code runs in proxy.ts and on the server. No "server-only" import
// here: proxy.ts is not bundled with the react-server condition. Never import this in a client file.

export const SESSION_COOKIE = "cl_admin";
export const SESSION_TTL_S = 8 * 60 * 60; // one working session

const enc = new TextEncoder();

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The secret, or null when it is missing or too short (login is then disabled, with a message). */
export function sessionSecret(): string | null {
  const s = process.env.SESSION_SECRET;
  return s && s.length >= 32 ? s : null;
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(secret: string, now = Date.now()) {
  const payload = b64url(enc.encode(JSON.stringify({ sub: "admin", exp: Math.floor(now / 1000) + SESSION_TTL_S })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

/** True only for an untampered, unexpired token signed with this secret. */
export async function verifySessionToken(token: string | undefined, secret: string | null, now = Date.now()) {
  if (!token || !secret) return false;
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return false;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromB64url(sig), enc.encode(payload));
    if (!ok) return false;
    const body = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { sub?: unknown; exp?: unknown };
    return body.sub === "admin" && typeof body.exp === "number" && body.exp * 1000 > now;
  } catch {
    return false;
  }
}
