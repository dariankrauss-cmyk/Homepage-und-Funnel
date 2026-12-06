import { describe, expect, it } from "vitest";
import {
  changePassphrase, contactAad, createVault, fromBase64, open, seal, unlockWithPassphrase,
  unlockWithRecoveryKey, WrongSecretError,
} from "./vault";

// Weniger Runden als im Betrieb (600.000), damit die Tests schnell bleiben.
const opts = { iterations: 2_000 };

describe("Weg B: Ende-zu-Ende-Verschlüsselung der NPL", () => {
  it("der Server sieht nur unlesbare Zeichen", async () => {
    const { dataKey } = await createVault("geheim", opts);
    const sealed = await seal(dataKey, contactAad("u1", "k1"), { name: "Erika Mustermann", reach: "0170 123" });
    const raw = new TextDecoder().decode(fromBase64(sealed.ct));
    expect(raw).not.toContain("Erika");
    expect(JSON.stringify(sealed)).not.toContain("0170");
    expect(await open(dataKey, contactAad("u1", "k1"), sealed)).toEqual({ name: "Erika Mustermann", reach: "0170 123" });
  });

  it("mit dem Kontakt-Passwort lässt sich der Tresor öffnen, mit einem falschen nicht", async () => {
    const { vault, dataKey } = await createVault("geheim", opts);
    const sealed = await seal(dataKey, "aad", { n: 1 });
    expect(await open(await unlockWithPassphrase(vault, "geheim"), "aad", sealed)).toEqual({ n: 1 });
    await expect(unlockWithPassphrase(vault, "falsch")).rejects.toBeInstanceOf(WrongSecretError);
  });

  it("der Wiederherstellungsschlüssel öffnet den Tresor, auch klein und ohne Bindestriche getippt", async () => {
    const { vault, recoveryKey, dataKey } = await createVault("geheim", opts);
    expect(recoveryKey).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
    const sealed = await seal(dataKey, "aad", "x");
    const typed = recoveryKey.toLowerCase().replace(/-/g, " ");
    expect(await open(await unlockWithRecoveryKey(vault, typed), "aad", sealed)).toBe("x");
    await expect(unlockWithRecoveryKey(vault, "AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA")).rejects.toBeInstanceOf(WrongSecretError);
  });

  it("Passwort vergessen: mit dem Wiederherstellungsschlüssel neu setzen, die Kontakte bleiben lesbar", async () => {
    const { vault, recoveryKey, dataKey } = await createVault("alt", opts);
    const sealed = await seal(dataKey, "aad", { name: "Max" });
    const next = await changePassphrase(vault, { recoveryKey }, "neu");
    await expect(unlockWithPassphrase(next, "alt")).rejects.toBeInstanceOf(WrongSecretError);
    expect(await open(await unlockWithPassphrase(next, "neu"), "aad", sealed)).toEqual({ name: "Max" });
    // Der Wiederherstellungsschlüssel gilt weiter.
    await expect(unlockWithRecoveryKey(next, recoveryKey)).resolves.toBeTruthy();
    // Gleicher Datenschlüssel, gleiche Kennung: Der Server erkennt, dass nur neu verpackt wurde.
    expect(next.keyId).toBe(vault.keyId);
  });

  it("jeder neue Tresor bekommt eine eigene Schlüsselkennung", async () => {
    const a = await createVault("x", opts);
    const b = await createVault("x", opts);
    expect(a.vault.keyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.vault.keyId).not.toBe(b.vault.keyId);
  });

  it("vertauschte Zeilen fallen auf: ein Datensatz lässt sich nur unter seiner Kennung öffnen", async () => {
    const { dataKey } = await createVault("geheim", opts);
    const sealed = await seal(dataKey, contactAad("u1", "k1"), { name: "A" });
    await expect(open(dataKey, contactAad("u1", "k2"), sealed)).rejects.toBeInstanceOf(WrongSecretError);
    await expect(open(dataKey, contactAad("u2", "k1"), sealed)).rejects.toBeInstanceOf(WrongSecretError);
  });

  it("der Datenschlüssel lässt sich nicht aus dem Browser exportieren", async () => {
    const { dataKey } = await createVault("geheim", opts);
    expect(dataKey.extractable).toBe(false);
  });
});
