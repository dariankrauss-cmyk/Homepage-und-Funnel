// Erzeugt das Schlüsselpaar, mit dem der Worker Freischaltungen signiert
// (ECDSA P-256, "ES256"). Aufruf: npm run key:entitlements
//
// Der private Schlüssel erscheint nur hier in der Ausgabe und wird nirgends
// gespeichert. Er gehört ausschließlich in das Cloudflare-Secret
// ENTITLEMENTS_PRIVATE_JWK, nie ins Repository und nie in den Browser.
// Der öffentliche Schlüssel kommt als NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY
// in den Build; mit ihm prüft der Browser die Signatur.
const { subtle } = globalThis.crypto;

const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
// Nur die Felder eines ES256-Schlüssels, ohne key_ops und ext.
const clean = ({ kty, crv, x, y, d }) => (d ? { kty, crv, x, y, d } : { kty, crv, x, y });
const priv = clean(await subtle.exportKey("jwk", pair.privateKey));
const pub = clean(await subtle.exportKey("jwk", pair.publicKey));

// Probe: Was der private Schlüssel signiert, muss der öffentliche bestätigen.
const alg = { name: "ECDSA", namedCurve: "P-256" };
const sig = { name: "ECDSA", hash: "SHA-256" };
const data = new TextEncoder().encode("probe");
const s = await subtle.sign(sig, await subtle.importKey("jwk", priv, alg, false, ["sign"]), data);
if (!(await subtle.verify(sig, await subtle.importKey("jwk", pub, alg, false, ["verify"]), s, data))) {
  console.error("Schlüsselprobe fehlgeschlagen. Bitte erneut ausführen.");
  process.exit(1);
}

console.log(`
1) Privater Schlüssel, GEHEIM. Nur als Cloudflare-Secret eintragen:
   npx wrangler secret put ENTITLEMENTS_PRIVATE_JWK
   und dann diese eine Zeile einfügen:

${JSON.stringify(priv)}

2) Öffentlicher Schlüssel. Als Build-Variable NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY
   (Cloudflare: Worker > Settings > Build > Variables and secrets):

${JSON.stringify(pub)}

Wird der Schlüssel getauscht, gelten alte Freischaltungen nicht mehr; der
Browser holt beim nächsten Öffnen automatisch eine neue.
`);
