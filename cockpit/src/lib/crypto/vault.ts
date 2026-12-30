/**
 * Ende-zu-Ende-Verschlüsselung (Weg B): gespeicherte Kontakte, Tagesnotizen und
 * Wochen- und Monatsrückblicke.
 *
 * - Ein zufälliger Datenschlüssel (AES-GCM, 256 Bit) verschlüsselt diese Daten,
 *   bevor sie das Gerät verlassen. In der App sind sie ganz normal lesbar.
 * - Er wird zweimal verpackt gespeichert: mit einem Schlüssel aus dem
 *   Tresor-Passwort (PBKDF2-SHA256) und mit einem aus dem
 *   Wiederherstellungsschlüssel (HKDF-SHA256). Der Server bekommt nur diese
 *   verpackten Fassungen und sieht nie den Datenschlüssel.
 * - Das Tresor-Passwort ist bewusst NICHT das Anmeldepasswort: das
 *   Anmeldepasswort kennt der Anmeldedienst, und mit Magic Link gibt es gar
 *   keins. Ein Schlüssel daraus würde die Aussage „wir können deine Kontakte
 *   und Notizen nicht lesen“ falsch machen.
 * - Jeder Datensatz wird an Nutzer, Art und Kennung gebunden (AAD), damit sich
 *   verschlüsselte Zeilen nicht unbemerkt vertauschen lassen: eine Notiz vom
 *   Montag lässt sich nicht als Notiz vom Dienstag oder als Kontakt ausgeben.
 *
 * Läuft im Browser und in Node 22 (WebCrypto).
 */

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const DEFAULT_ITERATIONS = 600_000;
const MIN_ITERATIONS = 1_000;
const RECOVERY_BYTES = 20; // 160 Bit
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export class WrongSecretError extends Error {
  constructor() {
    super("Passwort oder Wiederherstellungsschlüssel passt nicht.");
  }
}

export interface KeyVault {
  v: 1;
  /** Kennung des Datenschlüssels. Bleibt beim Passwortwechsel gleich; der Server lässt sie nicht austauschen. */
  keyId: string;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  wrappedByPassphrase: string;
  recoverySalt: string;
  wrappedByRecovery: string;
}

export interface Sealed {
  iv: string;
  ct: string;
}

// ---------- Hilfen ----------

/** Kopiert in einen frischen ArrayBuffer, den WebCrypto in jeder Umgebung annimmt. */
const buf = (b: Uint8Array): ArrayBuffer => {
  const out = new ArrayBuffer(b.byteLength);
  new Uint8Array(out).set(b);
  return out;
};

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = CROCKFORD.indexOf(ch);
    if (i < 0) throw new WrongSecretError();
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** Wiederherstellungsschlüssel in Vierergruppen, zum Ausdrucken. */
export function formatRecoveryKey(bytes: Uint8Array): string {
  return base32(bytes).match(/.{1,4}/g)!.join("-");
}

// ---------- Schlüssel ableiten ----------

async function passphraseKek(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", buf(enc.encode(passphrase.normalize("NFC"))), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

async function recoveryKek(recovery: Uint8Array, salt: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", buf(recovery), "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: buf(salt), info: buf(enc.encode("npl-recovery-v1")) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

async function wrap(dataKey: CryptoKey, kek: CryptoKey): Promise<string> {
  const iv = random(12);
  const wrapped = new Uint8Array(await subtle().wrapKey("raw", dataKey, kek, { name: "AES-GCM", iv: buf(iv) }));
  const out = new Uint8Array(iv.length + wrapped.length);
  out.set(iv);
  out.set(wrapped, iv.length);
  return toBase64(out);
}

async function unwrap(wrapped: string, kek: CryptoKey, extractable: boolean): Promise<CryptoKey> {
  const all = fromBase64(wrapped);
  try {
    return await subtle().unwrapKey(
      "raw", buf(all.slice(12)), kek, { name: "AES-GCM", iv: buf(all.slice(0, 12)) },
      { name: "AES-GCM", length: 256 }, extractable, ["encrypt", "decrypt"],
    );
  } catch {
    throw new WrongSecretError();
  }
}

// ---------- Tresor ----------

export interface CreatedVault {
  vault: KeyVault;
  /** Einmal anzeigen, zum Ausdrucken auffordern, nie speichern. */
  recoveryKey: string;
  dataKey: CryptoKey;
}

export async function createVault(passphrase: string, opts: { iterations?: number } = {}): Promise<CreatedVault> {
  const iterations = Math.max(MIN_ITERATIONS, opts.iterations ?? DEFAULT_ITERATIONS);
  const salt = random(16);
  const recoverySalt = random(16);
  const recovery = random(RECOVERY_BYTES);
  const extractable = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const vault: KeyVault = {
    v: 1,
    keyId: globalThis.crypto.randomUUID(),
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: toBase64(salt),
    wrappedByPassphrase: await wrap(extractable, await passphraseKek(passphrase, salt, iterations)),
    recoverySalt: toBase64(recoverySalt),
    wrappedByRecovery: await wrap(extractable, await recoveryKek(recovery, recoverySalt)),
  };
  // Für die Arbeit nur eine nicht exportierbare Fassung behalten.
  const dataKey = await unlockWithPassphrase(vault, passphrase);
  return { vault, recoveryKey: formatRecoveryKey(recovery), dataKey };
}

export async function unlockWithPassphrase(vault: KeyVault, passphrase: string, extractable = false): Promise<CryptoKey> {
  const kek = await passphraseKek(passphrase, fromBase64(vault.salt), vault.iterations);
  return unwrap(vault.wrappedByPassphrase, kek, extractable);
}

export async function unlockWithRecoveryKey(vault: KeyVault, recoveryKey: string, extractable = false): Promise<CryptoKey> {
  const kek = await recoveryKek(unbase32(recoveryKey), fromBase64(vault.recoverySalt));
  return unwrap(vault.wrappedByRecovery, kek, extractable);
}

/**
 * Neues Tresor-Passwort setzen, mit dem alten Passwort oder dem
 * Wiederherstellungsschlüssel. Kontakte und Notizen bleiben unverändert,
 * nur die Verpackung des Datenschlüssels wird erneuert.
 */
export async function changePassphrase(
  vault: KeyVault,
  proof: { passphrase: string } | { recoveryKey: string },
  newPassphrase: string,
): Promise<KeyVault> {
  const dk = "passphrase" in proof
    ? await unlockWithPassphrase(vault, proof.passphrase, true)
    : await unlockWithRecoveryKey(vault, proof.recoveryKey, true);
  const salt = random(16);
  return {
    ...vault,
    salt: toBase64(salt),
    wrappedByPassphrase: await wrap(dk, await passphraseKek(newPassphrase, salt, vault.iterations)),
  };
}

// ---------- Datensätze ----------

export async function seal(dataKey: CryptoKey, aad: string, value: unknown): Promise<Sealed> {
  const iv = random(12);
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv: buf(iv), additionalData: buf(enc.encode(aad)) },
    dataKey,
    buf(enc.encode(JSON.stringify(value))),
  );
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

export async function open<T = unknown>(dataKey: CryptoKey, aad: string, sealed: Sealed): Promise<T> {
  try {
    const pt = await subtle().decrypt(
      { name: "AES-GCM", iv: buf(fromBase64(sealed.iv)), additionalData: buf(enc.encode(aad)) },
      dataKey,
      buf(fromBase64(sealed.ct)),
    );
    return JSON.parse(dec.decode(pt)) as T;
  } catch {
    throw new WrongSecretError();
  }
}

/** Bindet einen Kontakt an Nutzer und Kennung. */
export const contactAad = (userId: string, contactId: string) => `contact:${userId}:${contactId}`;

/** Bindet eine Tagesnotiz an Nutzer und Tag ("2026-12-06"). */
export const noteAad = (userId: string, day: string) => `note:${userId}:${day}`;

/** Bindet einen Rückblick an Nutzer und Zeitraum ("2026-W49", "M2026-12"). */
export const reflectionAad = (userId: string, period: string) => `reflection:${userId}:${period}`;
