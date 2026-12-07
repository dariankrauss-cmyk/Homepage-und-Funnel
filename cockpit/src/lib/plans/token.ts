/**
 * Signierte Freischaltung vom Server.
 *
 * Der Server (worker/) signiert die berechneten Freischaltungen mit einem
 * privaten Schlüssel (ECDSA P-256). Der Browser prüft die Signatur mit dem
 * öffentlichen Schlüssel. So lässt sich der Tarif nicht durch Ändern des
 * Gerätespeichers erhöhen. Das ersetzt nicht die Prüfung auf dem Server:
 * Alles, was der Server speichert oder erzeugt (Abgleich, Berichte), prüft
 * er selbst noch einmal.
 *
 * Format: base64url(JSON-Kopf).base64url(JSON-Inhalt).base64url(Signatur),
 * wie ein JWT mit "alg": "ES256".
 */
import type { Entitlements } from "./entitlements";

export interface TokenPayload {
  /** Nutzer-ID */
  sub: string;
  /** Ausgestellt, Sekunden */
  iat: number;
  /** Gültig bis, Sekunden. Danach gilt FREE, bis ein neuer Token kommt. */
  exp: number;
  ent: Entitlements;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const ALG = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIG = { name: "ECDSA", hash: "SHA-256" } as const;

export async function signToken(payload: TokenPayload, privateJwk: JsonWebKey): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", privateJwk, ALG, false, ["sign"]);
  const head = b64url(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT" })));
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign(SIG, key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

/** Prüft Signatur und Ablauf. null bei jedem Fehler, nie eine Ausnahme. */
export async function verifyToken(token: string, publicJwk: JsonWebKey, nowSec = Date.now() / 1000): Promise<TokenPayload | null> {
  try {
    const [head, body, sig] = token.split(".");
    if (!head || !body || !sig) return null;
    const h = JSON.parse(dec.decode(fromB64url(head)));
    if (h.alg !== "ES256") return null;
    const key = await crypto.subtle.importKey("jwk", publicJwk, ALG, false, ["verify"]);
    const ok = await crypto.subtle.verify(SIG, key, fromB64url(sig) as BufferSource, enc.encode(`${head}.${body}`));
    if (!ok) return null;
    const p = JSON.parse(dec.decode(fromB64url(body))) as TokenPayload;
    if (typeof p.exp !== "number" || p.exp <= nowSec || !p.ent || !Array.isArray(p.ent.features)) return null;
    return p;
  } catch {
    return null;
  }
}
