import { describe, expect, it } from "vitest";
import {
  CLOSING_LIMITS, CLOSING_SUGGESTIONS, cleanName, closingCount, closingFields, closingName, emptyClosing, isClosingId,
  mergeClosing, nameTaken, newClosingId, normalizeClosing, renamedExtra, revivable, withClosingName, withExtraField,
  withoutExtra, type ClosingSetup,
} from "./closing";

const setup = (o: Partial<ClosingSetup> = {}): ClosingSetup => ({ ...emptyClosing(), ...o });
const f = (id: string, name: string) => ({ id, name });

describe("Abschluss: gespeicherte Begriffe lesen", () => {
  it("macht aus Unsinn den Stand ab Werk", () => {
    for (const raw of [undefined, null, 42, "x", [], { names: "x", extra: {}, removed: 3 }]) {
      expect(normalizeClosing(raw)).toEqual(emptyClosing());
    }
    expect(closingFields(undefined).map((x) => x.name)).toEqual(["Mandanten", "Vertriebspartner"]);
  });

  it("kürzt Namen auf eine Zeile mit höchstens 32 Zeichen und speichert den Namen ab Werk nicht", () => {
    const c = normalizeClosing({ names: { clients: "  Neue \n  Kunden  ", partners: "Vertriebspartner" } });
    expect(c.names).toEqual({ clients: "Neue Kunden" });
    expect(cleanName("  a \n\t b  ")).toBe("a b");
    expect(cleanName("x".repeat(40))).toHaveLength(CLOSING_LIMITS.name);
    expect(cleanName(7)).toBe("");
  });

  it("nimmt höchstens vier eigene Felder, jede Kennung einmal, nur mit Namen", () => {
    const c = normalizeClosing({
      extra: [f("xa", "A"), f("xa", "Doppelt"), f("kein gültiger", "B"), f("xc", "  "), f("xd", "D"), f("xe", "E"), f("xf", "F"), f("xg", "G")],
    });
    expect(c.extra).toEqual([f("xa", "A"), f("xd", "D"), f("xe", "E"), f("xf", "F")]);
  });

  it("vergibt jeden Namen nur einmal, sonst mit Zähler, damit beide Felder samt Werten sichtbar bleiben", () => {
    const c = normalizeClosing({
      names: { clients: "Policen" },
      extra: [f("xa", "policen"), f("xb", "Mandanten"), f("xc", `${"y".repeat(31)}z`)],
      removed: [f("xr", "Policen")],
    });
    expect(c.names).toEqual({ clients: "Policen" });
    expect(c.extra.map((x) => x.name)).toEqual(["policen (2)", "Mandanten", `${"y".repeat(31)}z`]);
    // Gemerkte entfernte Felder dürfen gleich heißen: Sie sind nicht sichtbar.
    expect(c.removed).toEqual([f("xr", "Policen")]);
    // Ein Name an der Längengrenze bekommt den Zähler, ohne zu lang zu werden.
    const long = normalizeClosing({ extra: [f("xa", "z".repeat(32)), f("xb", "Z".repeat(32))] });
    expect(long.extra[1].name).toBe(`${"Z".repeat(28)} (2)`);
  });

  it("zählt ein Feld, das zugleich aktiv und entfernt ist, als aktiv", () => {
    const c = normalizeClosing({ extra: [f("xa", "Policen")], removed: [f("xa", "Policen"), f("xb", "Verträge")] });
    expect(c.extra).toEqual([f("xa", "Policen")]);
    expect(c.removed).toEqual([f("xb", "Verträge")]);
  });

  it("übersteht Speichern und Laden ohne Änderung", () => {
    const c = normalizeClosing({ names: { partners: "Partner" }, extra: [f("xa", "Policen")], removed: [f("xb", "Verträge")] });
    expect(normalizeClosing(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
});

describe("Abschluss: Namen", () => {
  it("nennt feste Felder mit eigenem Namen, sonst mit dem Namen ab Werk", () => {
    const c = setup({ names: { clients: "Kunden" }, extra: [f("xa", "Policen")] });
    expect(closingName(c, "clients")).toBe("Kunden");
    expect(closingName(c, "partners")).toBe("Vertriebspartner");
    expect(closingFields(c)).toEqual([
      { id: "clients", name: "Kunden", fixed: true },
      { id: "partners", name: "Vertriebspartner", fixed: true },
      { id: "xa", name: "Policen", fixed: false },
    ]);
  });

  it("erkennt vergebene Namen ohne Rücksicht auf Groß- und Kleinschreibung, das eigene Feld ausgenommen", () => {
    const c = setup({ extra: [f("xa", "Policen")] });
    expect(nameTaken(c, " POLICEN ", "clients")).toBe(true);
    expect(nameTaken(c, "Policen", "xa")).toBe(false);
    expect(nameTaken(c, "mandanten", "xa")).toBe(true);
  });

  it("benennt ein festes Feld um; leer heißt wieder Name ab Werk; doppelt bleibt aus", () => {
    let c = withClosingName(setup(), "clients", " Kunden ");
    expect(c.names).toEqual({ clients: "Kunden" });
    expect(withClosingName(c, "partners", "kunden")).toBe(c);
    c = withClosingName(c, "clients", "");
    expect(c.names).toEqual({});
    expect(withClosingName(setup({ names: { clients: "X" } }), "clients", "Mandanten").names).toEqual({});
  });

  it("setzt den Namen ab Werk nicht zurück, wenn ein eigenes Feld so heißt", () => {
    const c = setup({ names: { clients: "Kunden" }, extra: [f("xa", "Mandanten")] });
    expect(withClosingName(c, "clients", "")).toBe(c);
  });

  it("schlägt nur gültige, verschiedene Namen vor", () => {
    expect(new Set(CLOSING_SUGGESTIONS.map((s) => s.toLowerCase())).size).toBe(CLOSING_SUGGESTIONS.length);
    for (const s of CLOSING_SUGGESTIONS) expect(cleanName(s)).toBe(s);
  });
});

describe("Abschluss: eigene Felder", () => {
  it("legt Felder an, an einer Stelle oder hinten, höchstens vier", () => {
    let c = setup();
    for (const [i, n] of ["A", "B", "C"].entries()) c = withExtraField(c, f(`x${i}`, n));
    c = withExtraField(c, f("xd", "D"), 1);
    expect(c.extra.map((x) => x.name)).toEqual(["A", "D", "B", "C"]);
    expect(withExtraField(c, f("xe", "E"))).toBe(c);
  });

  it("legt nichts an ohne Namen, mit doppeltem Namen, kaputter oder doppelter Kennung", () => {
    const c = setup({ extra: [f("xa", "Policen")] });
    expect(withExtraField(c, f("xb", "  "))).toBe(c);
    expect(withExtraField(c, f("xb", "policen"))).toBe(c);
    expect(withExtraField(c, f("xb", "Vertriebspartner"))).toBe(c);
    expect(withExtraField(c, f("kein gültiger", "Neu"))).toBe(c);
    expect(withExtraField(c, f("xa", "Neu"))).toBe(c);
  });

  it("benennt um, ohne leere oder doppelte Namen", () => {
    const c = setup({ extra: [f("xa", "Policen"), f("xb", "Verträge")] });
    expect(renamedExtra(c, "xa", " Polizzen ").extra[0]).toEqual(f("xa", "Polizzen"));
    expect(renamedExtra(c, "xa", "")).toBe(c);
    expect(renamedExtra(c, "xa", "VERTRÄGE")).toBe(c);
  });

  it("merkt sich entfernte Felder, das jüngste zuerst, höchstens zwölf", () => {
    let c = setup({ extra: [f("xa", "Policen"), f("xb", "Verträge")] });
    c = withoutExtra(c, "xa");
    expect(c).toEqual(setup({ extra: [f("xb", "Verträge")], removed: [f("xa", "Policen")] }));
    expect(withoutExtra(c, "xunbekannt")).toBe(c);
    c = withoutExtra(c, "xb");
    expect(c.removed.map((x) => x.id)).toEqual(["xb", "xa"]);
    let many = setup();
    for (let i = 0; i < 15; i++) many = withoutExtra(withExtraField(many, f(`x${i}`, `F${i}`)), `x${i}`);
    expect(many.removed).toHaveLength(CLOSING_LIMITS.removed);
    expect(many.removed[0].id).toBe("x14");
  });

  it("holt ein entferntes Feld unter seinem Namen zurück, samt Kennung", () => {
    const c = withoutExtra(setup({ extra: [f("xa", "Policen")] }), "xa");
    expect(revivable(c, " policen ")).toEqual(f("xa", "Policen"));
    expect(revivable(c, "Verträge")).toBeUndefined();
    expect(revivable(c, "")).toBeUndefined();
    const back = withExtraField(c, f("xa", "Policen"));
    expect(back).toEqual(setup({ extra: [f("xa", "Policen")] }));
  });

  it("erzeugt gültige, verschiedene Kennungen", () => {
    const ids = Array.from({ length: 50 }, newClosingId);
    for (const id of ids) expect(isClosingId(id)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("Abschluss: Sicherung zusammenführen", () => {
  it("nimmt Namen je Feld und eigene Felder je Kennung, die Sicherung gewinnt beim Namen", () => {
    const cur = setup({ names: { clients: "Kunden" }, extra: [f("xa", "Policen")] });
    const inc = setup({ names: { partners: "Partner" }, extra: [f("xa", "Polizzen"), f("xb", "Verträge")] });
    expect(mergeClosing(cur, inc)).toEqual(setup({
      names: { clients: "Kunden", partners: "Partner" },
      extra: [f("xa", "Polizzen"), f("xb", "Verträge")],
    }));
  });

  it("merkt sich Felder, die nicht mehr passen, statt sie zu verlieren", () => {
    const cur = setup({ extra: [f("xa", "A"), f("xb", "B"), f("xc", "C")], removed: [f("xr", "R")] });
    const inc = setup({ extra: [f("xd", "D"), f("xe", "E")], removed: [f("xs", "S")] });
    const m = mergeClosing(cur, inc);
    expect(m.extra.map((x) => x.id)).toEqual(["xa", "xb", "xc", "xd"]);
    expect(m.removed.map((x) => x.id)).toEqual(["xe", "xr", "xs"]);
  });

  it("macht gleiche Namen zweier Geräte eindeutig", () => {
    const m = mergeClosing(setup({ extra: [f("xa", "Policen")] }), setup({ extra: [f("xb", "Policen")] }));
    expect(m.extra.map((x) => x.name)).toEqual(["Policen", "Policen (2)"]);
  });

  it("zählt Angaben, die von den Werkseinstellungen abweichen", () => {
    expect(closingCount(emptyClosing())).toBe(0);
    expect(closingCount(setup({ names: { clients: "Kunden" }, extra: [f("xa", "A")], removed: [f("xb", "B")] }))).toBe(2);
  });
});
