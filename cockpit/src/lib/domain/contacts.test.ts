import { describe, expect, it } from "vitest";
import { contactsCsvRows, firstResponse, HISTORY_LIMIT, normalizeContact, responsesByDay, type Contact } from "./contacts";
import type { DateStr } from "./dates";

/*
 * Die Namensliste gibt es in der Oberfläche nicht mehr. Gespeicherte Kontakte
 * bleiben aber erhalten: Sie werden gelesen, gesichert, als CSV ausgegeben,
 * und ihr Verlauf liefert einmalig die Rückmeldungen für die Tageswerte.
 */

describe("Umschlüsselung aus der Planungstabelle", () => {
  it("Vertriebspartner → vp, Hoch → hoch, Terminiert: Ja → termin", () => {
    const c = normalizeContact({ vn: "Max", nn: "Muster", pot: "Vertriebspartner", prio: "Hoch", term: "Ja" });
    expect(c).toMatchObject({ name: "Max Muster", potential: "vp", priority: "hoch", status: "termin", maxStage: 3 });
  });
  it("weitere Altwerte", () => {
    expect(normalizeContact({ name: "A", pot: "EG", prio: "NPC", ki: "Nein" })).toMatchObject({ potential: "eg", priority: "niedrig", status: "nein" });
    expect(normalizeContact({ name: "B", term: "Abgelehnt (Followup)" }).status).toBe("followup");
    expect(normalizeContact({ name: "C", ki: "Ja" }).status).toBe("interesse");
    expect(normalizeContact({ name: "D", lk: "2026-11-02" }).status).toBe("kontaktiert");
    expect(normalizeContact({ name: "E" })).toMatchObject({ status: "neu", potential: "offen", priority: "mittel" });
  });
  it("Kurzschlüssel des Prototyps", () => {
    const c = normalizeContact({ id: "k1", name: "F", kontakt: "@f", fu: "2026-12-10", hist: [{ d: "2026-12-01", t: "x" }], topvp: true, ts: 5 });
    expect(c).toMatchObject({ id: "k1", reach: "@f", followUp: "2026-12-10", topPartner: true, createdAt: 5 });
    expect(c.history).toEqual([{ date: "2026-12-01", text: "x" }]);
  });
});

describe("Gespeicherte Kontakte", () => {
  it("überstehen Speichern und Laden samt Kontaktstopp; alte Kontakte haben keinen Stopp", () => {
    const c = normalizeContact({ id: "s", name: "Mara Beispiel", stop: true, stopSince: "2026-12-06", note: "wichtig" });
    expect(normalizeContact(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(c).toMatchObject({ stop: true, stopSince: "2026-12-06", note: "wichtig" });
    expect(normalizeContact({ name: "Alt" })).toMatchObject({ stop: false, stopSince: "" });
    // Ohne Stopp kein Datum, auch wenn eins mitkommt.
    expect(normalizeContact({ name: "X", stopSince: "2026-12-06" }).stopSince).toBe("");
  });
  it("verwerfen kaputte Verlaufseinträge und behalten die neuesten", () => {
    const hist = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => ({ date: "2026-12-01", text: `e${i}` }));
    const c = normalizeContact({ name: "X", history: [...hist, { date: "kaputt", text: "y" }, { date: "2026-12-02" }] });
    expect(c.history).toHaveLength(HISTORY_LIMIT);
    expect(c.history.at(-1)?.text).toBe(`e${HISTORY_LIMIT + 4}`);
  });
});

describe("CSV der gespeicherten Kontakte", () => {
  it("sieben Listenspalten zuerst, Kontaktstopp mit Datum", () => {
    const c = normalizeContact({ name: "Erika", reach: "0171", potential: "vp", nextStep: "=SUMME(A1)", stop: true, stopSince: "2026-12-06" });
    const rows = contactsCsvRows([c]);
    expect(rows[0].slice(0, 7)).toEqual(["Name", "Kontaktmöglichkeit", "Potenzial", "Priorität", "Status", "Nächste Aktion", "Follow-up"]);
    expect(rows[1]).toContain("ja, seit 2026-12-06");
    expect(rows[1][2]).toBe("Vertriebspartner");
    // Die Formel bleibt Text; unschädlich macht sie erst toCsv (siehe briefing.test).
    expect(rows[1][5]).toBe("=SUMME(A1)");
  });
});

const contact = (id: string, history: { date: DateStr; text: string }[]): Contact =>
  normalizeContact({ id, name: id, status: "gespraech", maxStage: 2, history });

describe("Rückmeldungen aus dem Verlauf", () => {
  it("zählen den ersten Wechsel auf „Im Gespräch“ oder weiter, nicht spätere", () => {
    const c = contact("a", [
      { date: "2026-11-01", text: "Status: Neu → Kontaktiert" },
      { date: "2026-12-03", text: "Status: Im Gespräch → Termin vereinbart" },
      { date: "2026-12-01", text: "Status: Kontaktiert → Im Gespräch" },
    ]);
    // Reihenfolge im Verlauf egal: Es zählt das früheste Datum.
    expect(firstResponse(c)).toBe("2026-12-01");
  });

  it("zählen auch den direkten Sprung zum Termin und ignorieren fremde Einträge", () => {
    const c = contact("b", [
      { date: "2026-12-02", text: "Wiedervorlage auf 5. Dez" },
      { date: "2026-12-02", text: "Status: Kontaktiert → Termin vereinbart" },
    ]);
    expect(firstResponse(c)).toBe("2026-12-02");
    expect(firstResponse(contact("c", [{ date: "2026-12-02", text: "Kontaktiert" }]))).toBeNull();
    expect(firstResponse(contact("d", [{ date: "2026-12-02", text: "Status: Termin vereinbart → Gewonnen" }]))).toBeNull();
  });

  it("je Tag so viele, wie an dem Tag zum ersten Mal geantwortet haben", () => {
    const list = [
      contact("a", [{ date: "2026-12-01", text: "Status: Neu → Interesse vorhanden" }]),
      contact("b", [{ date: "2026-12-01", text: "Status: Kontaktiert → Im Gespräch" }]),
      contact("c", [{ date: "2026-12-04", text: "Status: Kontaktiert → Termin vereinbart" }]),
      contact("d", [{ date: "2026-12-04", text: "Notiz" }]),
    ];
    expect(responsesByDay(list)).toEqual({ "2026-12-01": 2, "2026-12-04": 1 });
    expect(responsesByDay([])).toEqual({});
  });
});
