import { describe, expect, it } from "vitest";
import { mergeBackup, readBackup, writeBackup } from "./backup";
import {
  cleanScore, emptyMisc, mergeMisc, MISC_LIMITS, MISC_SUGGESTIONS, miscCount, miscTitle, normalizeMisc, withMiscField,
  withMiscTitle, withoutMiscField, type MiscField,
} from "./misc";

const field = (id: string, o: Partial<MiscField> = {}): MiscField => ({ id, icon: "heart", title: "Gesundheit", note: "", score: 7, ...o });

describe("Sonstiges: eigene Felder", () => {
  it("liest nur gültige Felder: mit Kennung und Überschrift, Skala 0 bis 10, bekanntes Symbol", () => {
    const b = normalizeMisc({
      title: "  Mein   Leben  ",
      fields: [
        { id: "a", icon: "family", title: " Familie ", note: "Sonntag\r\nAnrufen ", score: 8.4 },
        { id: "b", icon: "rakete", title: "Sport", score: 14 },
        { id: "c", title: "", score: 3 },
        { title: "ohne Kennung" },
        { id: "a", title: "doppelt" },
        { id: "d", title: "Notiz", score: "keine" },
        "Unsinn",
      ],
    });
    expect(b.title).toBe("Mein Leben");
    expect(b.fields).toEqual([
      { id: "a", icon: "family", title: "Familie", note: "Sonntag\nAnrufen", score: 8 },
      { id: "b", icon: "note", title: "Sport", note: "", score: 10 },
      { id: "d", icon: "note", title: "Notiz", note: "", score: null },
    ]);
    expect(normalizeMisc(null)).toEqual(emptyMisc());
    expect(cleanScore(-2)).toBe(0);
    expect(cleanScore("")).toBeNull();
  });

  it("begrenzt Längen und Anzahl", () => {
    const many = Array.from({ length: 30 }, (_, i) => field(`f${i}`));
    expect(normalizeMisc({ fields: many }).fields).toHaveLength(MISC_LIMITS.fields);
    const long = normalizeMisc({ title: "x".repeat(99), fields: [field("a", { title: "y".repeat(99), note: "z".repeat(2000) })] });
    expect(long.title).toHaveLength(MISC_LIMITS.title);
    expect(long.fields[0].title).toHaveLength(MISC_LIMITS.fieldTitle);
    expect(long.fields[0].note).toHaveLength(MISC_LIMITS.note);
    // Über der Grenze legt Plus kein weiteres Feld an, ändern geht weiter.
    const full = normalizeMisc({ fields: many });
    expect(withMiscField(full, field("neu"))).toEqual(full);
    expect(withMiscField(full, field("f0", { score: 1 })).fields[0].score).toBe(1);
  });

  it("legt an, ändert, löscht und benennt das Widget um", () => {
    let b = withMiscField(emptyMisc(), field("a"));
    b = withMiscField(b, field("b", { title: "Notiz", icon: "note", score: null, note: "Steuer" }));
    b = withMiscField(b, field("a", { score: 9 }));
    expect(b.fields.map((f) => [f.id, f.score])).toEqual([["a", 9], ["b", null]]);
    // Ohne Überschrift wird nichts gespeichert.
    expect(withMiscField(b, field("c", { title: "  " }))).toEqual(b);
    b = withoutMiscField(b, "a");
    expect(b.fields.map((f) => f.id)).toEqual(["b"]);
    expect(miscTitle(b)).toBe("Sonstiges");
    expect(miscTitle(withMiscTitle(b, " Lebensbereiche "))).toBe("Lebensbereiche");
    expect(miscCount(withMiscTitle(b, "Privat"))).toBe(2);
  });

  it("stellt ein gelöschtes Feld mit Rückgängig an seinen alten Platz", () => {
    const b = { title: "", fields: [field("a"), field("b", { title: "Sport" }), field("c", { title: "Familie" })] };
    const gone = withoutMiscField(b, "b");
    expect(withMiscField(gone, b.fields[1], 1).fields.map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(withMiscField(gone, b.fields[1], 99).fields.map((f) => f.id)).toEqual(["a", "c", "b"]);
    expect(withMiscField(gone, b.fields[1], -3).fields.map((f) => f.id)).toEqual(["b", "a", "c"]);
  });

  it("schlägt Lebensbereiche mit Skala und eine Notiz ohne Skala vor", () => {
    expect(MISC_SUGGESTIONS.map((s) => s.title)).toContain("Gesundheit");
    expect(MISC_SUGGESTIONS.find((s) => s.title === "Notiz")?.scored).toBe(false);
  });

  it("führt eine Sicherung je Feld zusammen; eigene Felder bleiben", () => {
    const cur = { title: "Privat", fields: [field("a", { score: 2 }), field("b", { title: "Sport" })] };
    const inc = { title: "", fields: [field("a", { score: 6 }), field("c", { title: "Finanzen" })] };
    const out = mergeMisc(cur, inc);
    expect(out.title).toBe("Privat");
    expect(out.fields.map((f) => [f.id, f.score])).toEqual([["a", 6], ["b", 7], ["c", 7]]);
  });
});

describe("Sonstiges in der Sicherung", () => {
  it("geht hin und zurück ohne Verlust und zählt die Angaben", () => {
    const first = readBackup({ app: "cockpit", misc: { title: "Privat", fields: [field("a", { note: "Vorsorge" })] } });
    expect(first.stats.misc).toBe(2);
    const again = readBackup(JSON.parse(JSON.stringify(writeBackup(first.data)))).data;
    expect(again.misc).toEqual({ title: "Privat", fields: [field("a", { note: "Vorsorge" })] });
  });

  it("ältere Sicherungen ohne „Sonstiges“ bleiben gültig, und Zusammenführen behält die eigenen Felder", () => {
    const old = readBackup({ app: "praelux-planung", days: {} });
    expect(old.data.misc).toEqual(emptyMisc());
    expect(old.stats.misc).toBe(0);
    const cur = readBackup({ app: "cockpit", misc: { fields: [field("a")] } }).data;
    expect(mergeBackup(cur, old.data).data.misc.fields.map((f) => f.id)).toEqual(["a"]);
  });
});
