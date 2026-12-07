import { describe, expect, it } from "vitest";
import { getEntitlements } from "./entitlements";
import { b64url, fromB64url, signToken, verifyToken, type TokenPayload } from "./token";

async function keys() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return {
    priv: await crypto.subtle.exportKey("jwk", pair.privateKey),
    pub: await crypto.subtle.exportKey("jwk", pair.publicKey),
  };
}

const payload = (exp: number): TokenPayload => ({
  sub: "u1", iat: 1000, exp,
  ent: getEntitlements({ plan: "plus", status: "active" }),
});

describe("Signierte Freischaltung", () => {
  it("prüft eine gültige Signatur", async () => {
    const k = await keys();
    const t = await signToken(payload(5000), k.priv);
    const p = await verifyToken(t, k.pub, 2000);
    expect(p?.ent.plan).toBe("plus");
  });

  it("lehnt Abgelaufenes, Verändertes und fremde Schlüssel ab", async () => {
    const k = await keys();
    const other = await keys();
    const t = await signToken(payload(5000), k.priv);
    expect(await verifyToken(t, k.pub, 6000)).toBeNull();
    expect(await verifyToken(t, other.pub, 2000)).toBeNull();
    // Tarif im Inhalt hochsetzen: Signatur passt nicht mehr.
    const [h, b, s] = t.split(".");
    const body = JSON.parse(new TextDecoder().decode(fromB64url(b)));
    body.ent.plan = "premium";
    const forged = `${h}.${b64url(new TextEncoder().encode(JSON.stringify(body)))}.${s}`;
    expect(await verifyToken(forged, k.pub, 2000)).toBeNull();
    // Kein Algorithmus-Wechsel auf "none".
    const none = `${b64url(new TextEncoder().encode('{"alg":"none"}'))}.${b}.`;
    expect(await verifyToken(none, k.pub, 2000)).toBeNull();
    expect(await verifyToken("kaputt", k.pub, 2000)).toBeNull();
  });
});
