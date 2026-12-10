import { describe, expect, it } from "vitest";
import { filterContacts, NO_FILTER, normalizeContact, todayList, type Contact } from "./contacts";
import { contactScore, DEFAULT_NPL_COLUMNS, nextAction, normalizeColumns, pipeline, scoreWhy } from "./npl";

const TODAY = "2026-12-06";
const c = (over: Partial<Contact> & { id: string }): Contact => normalizeContact({ name: over.id, ...over });

describe("Dringlichkeit", () => {
  it("nennt jeden Baustein mit Punkten, die Summe ist der Score", () => {
    const x = c({ id: "a", priority: "hoch", status: "followup", maxStage: 2, followUp: "2026-12-01", lastContact: "2026-11-10", topPartner: true });
    const s = contactScore(x, TODAY);
    expect(s.parts.map((p) => [p.label, p.points])).toEqual([
      ["Priorität hoch", 40],
      ["Wiedervorlage überfällig", 50],
      ["Im Gespräch bis Beratung", 25],
      ["Follow-up notwendig", 20],
      ["26 Tage ohne Kontakt", 13],
      ["Top 25 Vertriebspartner", 15],
    ]);
    expect(s.points).toBe(163);
    expect(scoreWhy(s.parts)).toBe("Priorität hoch 40 · Wiedervorlage überfällig 50 · Im Gespräch bis Beratung 25 · Follow-up notwendig 20 · 26 Tage ohne Kontakt 13 · Top 25 Vertriebspartner 15");
  });

  it("gibt keinen Punkt für niedrige Priorität und frischen Kontakt", () => {
    const s = contactScore(c({ id: "b", priority: "niedrig", status: "kontaktiert", maxStage: 1, lastContact: "2026-12-04" }), TODAY);
    expect(s).toEqual({ points: 0, parts: [] });
    expect(scoreWhy(s.parts)).toBe("Keine Punkte");
  });

  it("ordnet „Heute kontaktieren“ nach genau diesem Score", () => {
    const list = [
      c({ id: "leise", priority: "niedrig", status: "kontaktiert", maxStage: 1, lastContact: "2026-12-05" }),
      c({ id: "fällig", priority: "mittel", status: "gespraech", maxStage: 2, followUp: TODAY, lastContact: "2026-12-01" }),
      c({ id: "überfällig", priority: "hoch", status: "kontaktiert", maxStage: 1, followUp: "2026-12-02", lastContact: "2026-12-01" }),
      c({ id: "gewonnen", priority: "hoch", status: "gewonnen", maxStage: 5 }),
    ];
    const order = todayList(list, TODAY).map((x) => x.id);
    expect(order).toEqual(["überfällig", "fällig", "leise"]);
    const scores = order.map((id) => contactScore(list.find((x) => x.id === id)!, TODAY).points);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });
});

describe("Empfohlene nächste Handlung", () => {
  const act = (over: Partial<Contact>) => nextAction(c({ id: "x", ...over }), TODAY);

  it("stellt fällige Wiedervorlagen vor alles andere", () => {
    expect(act({ status: "termin", maxStage: 3, followUp: "2026-12-03" })).toEqual({ label: "Nachfassen", why: "Wiedervorlage seit 3. Dez fällig", urgent: true });
    expect(act({ status: "neu", followUp: TODAY })).toMatchObject({ label: "Heute nachfassen", urgent: true });
  });

  it("folgt dem Status", () => {
    expect(act({ status: "neu" })?.label).toBe("Erstkontakt aufnehmen");
    expect(act({ status: "kontaktiert", maxStage: 1, lastContact: "2026-12-05" })).toMatchObject({ label: "Antwort abwarten", why: "Kontaktiert vor 1 Tag" });
    expect(act({ status: "kontaktiert", maxStage: 1, lastContact: "2026-11-30" })).toMatchObject({ label: "Nachfassen", why: "Kontaktiert vor 6 Tagen" });
    expect(act({ status: "interesse", maxStage: 2 })?.label).toBe("Termin vorschlagen");
    expect(act({ status: "followup", maxStage: 2 })?.label).toBe("Wiedervorlage setzen");
    expect(act({ status: "followup", maxStage: 2, followUp: "2026-12-12" })?.label).toBe("Am 12. Dez melden");
    expect(act({ status: "beratung", maxStage: 4 })?.label).toBe("Entscheidung einholen");
  });

  it("schweigt bei Kontaktstopp, „Kein Interesse“ und frisch Gewonnenen", () => {
    expect(act({ status: "gespraech", maxStage: 2, stop: true })).toBeNull();
    expect(act({ status: "nein", maxStage: 2 })).toBeNull();
    expect(act({ status: "gewonnen", maxStage: 5, lastContact: "2026-12-01" })).toBeNull();
    expect(act({ status: "gewonnen", maxStage: 5, lastContact: "2026-10-01" })?.label).toBe("Nach Empfehlungen fragen");
  });
});

describe("Pipeline und Spalten", () => {
  const all = [
    c({ id: "1", status: "neu" }), c({ id: "2", status: "offen" }), c({ id: "3", status: "interesse", maxStage: 2 }),
    c({ id: "4", status: "followup", maxStage: 2 }), c({ id: "5", status: "gewonnen", maxStage: 5 }),
    c({ id: "6", status: "gespraech", maxStage: 2, stop: true }), c({ id: "7", status: "nein", maxStage: 1 }),
  ];

  it("zählt je Stufe und Kontaktstopp getrennt", () => {
    const p = pipeline(all);
    expect(p.segs.map((s) => [s.id, s.count])).toEqual([["neu", 2], ["kontaktiert", 0], ["gespraech", 2], ["termin", 0], ["beratung", 0], ["gewonnen", 1], ["nein", 1]]);
    expect([p.stopped, p.total]).toEqual([1, 7]);
  });

  it("filtert die Liste nach einer Stufe, ohne Kontaktstopp", () => {
    expect(filterContacts(all, { ...NO_FILTER, stage: "gespraech" }, TODAY).map((x) => x.id).sort()).toEqual(["3", "4"]);
    expect(filterContacts(all, { ...NO_FILTER, stage: "neu" }, TODAY)).toHaveLength(2);
  });

  it("liest gespeicherte Spalten robust", () => {
    expect(normalizeColumns(undefined)).toEqual(DEFAULT_NPL_COLUMNS);
    expect(normalizeColumns(["score", "quatsch", "status", "score"])).toEqual(["status", "score"]);
    expect(normalizeColumns([])).toEqual([]);
  });
});
