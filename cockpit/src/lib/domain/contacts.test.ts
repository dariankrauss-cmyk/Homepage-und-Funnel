import { describe, expect, it } from "vitest";
import { STATUSES } from "./catalog";
import {
  autoPriority, autoPriorityWhy, contactsCsvRows, createContact, dueFollowUps, duplicateIds, duplicatesOf, filterContacts,
  followAutoPriority, isFiltered, KANBAN, liveContacts, markContacted, NO_FILTER, normalizeContact, reachKey, setStatus, setStop,
  suggestFollowUp, todayList, todayReason, type ContactFilter,
} from "./contacts";
import { funnel, outputPerf, quotas } from "./quotas";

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

describe("Statuswechsel", () => {
  it("setzt Erstkontakt, letzten Kontakt, Abschluss, höchste Stufe und Verlauf", () => {
    let c = createContact("Erika", "");
    c = setStatus(c, "termin", "2026-12-01");
    expect(c).toMatchObject({ firstContact: "2026-12-01", lastContact: "2026-12-01", maxStage: 3, wonAt: "" });
    c = setStatus(c, "gewonnen", "2026-12-20");
    expect(c).toMatchObject({ firstContact: "2026-12-01", wonAt: "2026-12-20", maxStage: 5 });
    c = setStatus(c, "nein", "2026-12-21");
    expect(c.maxStage).toBe(5);
    expect(c.history.map((h) => h.text)).toEqual([
      "Status: Neu → Termin vereinbart",
      "Status: Termin vereinbart → Gewonnen",
      "Status: Gewonnen → Kein Interesse",
    ]);
  });
  it("„Heute kontaktiert“ hebt Neue auf Kontaktiert", () => {
    expect(markContacted(createContact("X", ""), "2026-12-06")).toMatchObject({ status: "kontaktiert", lastContact: "2026-12-06" });
  });
});

describe("Wen heute kontaktieren", () => {
  it("überfällig vor hoher Priorität, ohne Kein Interesse und Gewonnene", () => {
    const list = [
      normalizeContact({ id: "1", name: "Hoch", prio: "hoch", lk: "2026-12-05", status: "kontaktiert" }),
      normalizeContact({ id: "2", name: "Ueberfaellig", prio: "niedrig", fu: "2026-12-01", lk: "2026-12-05", status: "kontaktiert" }),
      normalizeContact({ id: "3", name: "Nein", prio: "hoch", status: "nein" }),
      normalizeContact({ id: "4", name: "Gewonnen", prio: "hoch", status: "gewonnen" }),
    ];
    expect(todayList(list, "2026-12-06").map((c) => c.name)).toEqual(["Ueberfaellig", "Hoch"]);
  });
});

describe("Quoten und Trichter", () => {
  const contacts = [
    normalizeContact({ name: "a", status: "gewonnen", pot: "mandant", first: "2026-11-01", won: "2026-11-11" }),
    normalizeContact({ name: "b", status: "termin", pot: "vp" }),
    normalizeContact({ name: "c", status: "gespraech" }),
    normalizeContact({ name: "d", status: "kontaktiert" }),
    normalizeContact({ name: "e", status: "neu" }),
  ];
  it("der Trichter zählt die je erreichte Stufe", () => {
    expect(funnel(contacts).map((s) => s.value)).toEqual([5, 4, 3, 2, 1, 1]);
  });
  it("ohne Aktivität keine Terminierungsquote, nie 0 %", () => {
    expect(quotas({}, contacts, ["2026-12-01"]).terminierung.v).toBeNull();
  });
  it("Quoten nennen Zähler und Nenner", () => {
    const q = quotas({ "2026-12-01": { counts: { online: 8, calls: 2 }, appointments: { online: 2 } } }, contacts, ["2026-12-01"]);
    expect(q.terminierung).toMatchObject({ v: 0.2, a: 2, b: 10 });
    expect(q.rueckmeldung).toMatchObject({ v: 0.75, a: 3, b: 4 });
    expect(q.abschluss).toMatchObject({ v: 0.5, a: 1, b: 2 });
    expect(q.proMandant).toMatchObject({ v: 4, a: 4, b: 1 });
    expect(q.proVp.v).toBeNull();
    expect(q.dauer.v).toBe(10);
    expect(q.kanal.find((k) => k.id === "online")).toMatchObject({ activity: 8, appointments: 2, q: 0.25 });
    expect(q.kanal.find((k) => k.id === "offline")?.q).toBeNull();
  });
  it("Output-Erfüllung über gesetzte Ziele, ohne Ziel kein Wert", () => {
    const days = { "2026-12-01": { counts: {}, appointments: { online: 3 }, revenue: 5000 } };
    expect(outputPerf(days, ["2026-12-01"], undefined)).toBeNull();
    expect(outputPerf(days, ["2026-12-01"], { appointments: 6, clients: 0, partners: 0, revenue: 2500 })).toBe(0.75);
  });
});

describe("Namensliste: Filter und Reihenfolge", () => {
  const T = "2026-12-06";
  const mk = (o: Record<string, unknown>) => normalizeContact(o);
  const list = [
    mk({ id: "a", name: "Anna Alt", priority: "niedrig", createdAt: 1 }),
    mk({ id: "b", name: "Bernd Bau", priority: "hoch", followUp: "2026-12-09", createdAt: 2 }),
    mk({ id: "c", name: "Carla Chef", priority: "hoch", followUp: "2026-12-01", job: "Zahnärztin", createdAt: 3 }),
    mk({ id: "d", name: "Dora Dorn", priority: "mittel", followUp: "2026-12-06", status: "nein", createdAt: 4 }),
    mk({ id: "e", name: "Emil Eck", priority: "mittel", topPartner: true, potential: "vp", createdAt: 5 }),
    mk({ id: "f", name: "Frida Fink", priority: "hoch", createdAt: 0 }),
  ];
  const ids = (f: Partial<ContactFilter>) => filterContacts(list, { ...NO_FILTER, ...f }, T).map((c) => c.id);

  it("ordnet nach Priorität, dann früheste Wiedervorlage, dann Erfassung", () => {
    expect(ids({})).toEqual(["c", "b", "f", "d", "e", "a"]);
  });
  it("sucht in Name, Kontakt, nächstem Schritt, Notiz und Beruf, ohne Groß- und Kleinschreibung", () => {
    expect(ids({ q: "zahn" })).toEqual(["c"]);
    expect(ids({ q: "  EMIL " })).toEqual(["e"]);
  });
  it("Schnellfilter: fällig, überfällig, Top-Listen; „Kein Interesse“ ist nie fällig", () => {
    expect(ids({ only: "fu" })).toEqual(["c"]);
    expect(ids({ only: "od" })).toEqual(["c"]);
    expect(ids({ only: "topvp" })).toEqual(["e"]);
    expect(ids({ only: "topmd" })).toEqual([]);
  });
  it("Potenzial, Priorität und Status lassen sich kombinieren", () => {
    expect(ids({ priority: "mittel", status: "nein" })).toEqual(["d"]);
    expect(ids({ potential: "vp", priority: "hoch" })).toEqual([]);
    expect(isFiltered(NO_FILTER)).toBe(false);
    expect(isFiltered({ ...NO_FILTER, q: "  " })).toBe(false);
    expect(isFiltered({ ...NO_FILTER, only: "od" })).toBe(true);
  });
  it("jeder Status steht in genau einer Kanban-Spalte", () => {
    const all = KANBAN.flatMap((k) => k.statuses);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(STATUSES.map((s) => s.id).sort());
  });
  it("nennt den Grund für einen Vorschlag", () => {
    expect(todayReason(list[2], T)).toBe("überfällig");
    expect(todayReason(mk({ name: "X", followUp: T }), T)).toBe("heute fällig");
    expect(todayReason(list[5], T)).toBe("hohe Priorität");
    expect(todayReason(list[0], T)).toBe("");
  });
});

describe("Kontaktstopp", () => {
  const T = "2026-12-06";
  it("nimmt den Kontakt aus Vorschlägen und Wiedervorlagen, die Daten bleiben", () => {
    const c = normalizeContact({ id: "s", name: "Stefan Stopp", priority: "hoch", followUp: "2026-12-01", note: "wichtig" });
    const stopped = setStop(c, true, T);
    expect(stopped).toMatchObject({ stop: true, stopSince: T, followUp: "", note: "wichtig" });
    expect(stopped.history.at(-1)).toEqual({ date: T, text: "Kontaktstopp gesetzt" });
    expect(todayList([stopped], T)).toEqual([]);
    expect(dueFollowUps([stopped], T)).toEqual([]);
    expect(liveContacts([stopped])).toEqual([]);
    expect(suggestFollowUp(stopped, T)).toBeNull();
    expect(filterContacts([c, stopped], { ...NO_FILTER, only: "stop" }, T).map((x) => x.stop)).toEqual([true]);
    expect(setStop(stopped, true, T)).toBe(stopped);
    expect(setStop(stopped, false, T)).toMatchObject({ stop: false, stopSince: "" });
  });
  it("übersteht Speichern und Laden; alte Kontakte haben keinen Stopp", () => {
    const c = setStop(normalizeContact({ name: "A" }), true, T);
    expect(normalizeContact(JSON.parse(JSON.stringify(c)))).toMatchObject({ stop: true, stopSince: T });
    expect(normalizeContact({ name: "Alt" })).toMatchObject({ stop: false, stopSince: "" });
  });
});

describe("Mögliche Doppelte", () => {
  const mk = (id: string, name: string, reach = "") => normalizeContact({ id, name, reach });
  it("gleicher Name oder gleiche Nummer in anderer Schreibweise", () => {
    const list = [
      mk("a", "Erika Muster"), mk("b", "erika  muster"), mk("c", "Paula", "+49 170 1111111"), mk("d", "P. Kranz", "0170 1111111"),
      mk("e", "Zora", "@zora.z"), mk("f", "Zora Z.", "@Zora.Z"), mk("g", "Al", ""), mk("h", "Al", ""), mk("i", "Ida", "12 34"),
      mk("j", "Jan", "1234"),
    ];
    expect([...duplicateIds(list)].sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(duplicatesOf(list[2], list).map((c) => c.id)).toEqual(["d"]);
    expect(filterContacts(list, { ...NO_FILTER, only: "dup" }, "2026-12-06")).toHaveLength(6);
  });
  it("Schlüssel der Kontaktmöglichkeit", () => {
    expect(reachKey("+49 (170) 111-1111")).toBe(reachKey("01701111111"));
    expect(reachKey("123")).toBe("");
    expect(reachKey("@ab")).toBe("");
    expect(reachKey("  ")).toBe("");
  });
});

describe("Automatische Priorität", () => {
  const mk = (o: Record<string, unknown>) => normalizeContact({ name: "X", ...o });
  it("Punkte aus Potenzial und Nähe, ohne Angaben Mittel", () => {
    expect(autoPriority(mk({}))).toBe("mittel");
    expect(autoPriority(mk({ potential: "vp", proximity: "A" }))).toBe("hoch");
    expect(autoPriority(mk({ potential: "mandant", proximity: "B" }))).toBe("mittel");
    expect(autoPriority(mk({ potential: "eg", proximity: "C" }))).toBe("niedrig");
    expect(autoPriority(mk({ potential: "offen", proximity: "C" }))).toBe("niedrig");
    expect(autoPriorityWhy(mk({ potential: "vp", proximity: "A" }))).toBe("Vertriebspartner, Nähe A");
  });
  it("folgt Potenzial und Nähe nur, solange niemand die Priorität selbst gesetzt hat", () => {
    const fresh = mk({});
    const up = followAutoPriority(fresh, { ...fresh, potential: "vp", proximity: "A" });
    expect(up.priority).toBe("hoch");
    const manual = { ...up, priority: "niedrig" as const };
    expect(followAutoPriority(manual, { ...manual, proximity: "B" }).priority).toBe("niedrig");
    // Die Änderung der Priorität selbst wird nie überschrieben.
    expect(followAutoPriority(up, { ...up, priority: "mittel" }).priority).toBe("mittel");
  });
});

describe("Wiedervorlage-Vorschlag", () => {
  const T = "2026-12-06";
  it("Abstand nach Status, halbiert bei hoher und verdoppelt bei niedriger Priorität", () => {
    const c = normalizeContact({ name: "X", status: "kontaktiert" });
    expect(suggestFollowUp(c, T)).toMatchObject({ date: "2026-12-09", days: 3 });
    expect(suggestFollowUp({ ...c, priority: "hoch" }, T)).toMatchObject({ days: 2 });
    expect(suggestFollowUp({ ...c, priority: "niedrig" }, T)?.why).toMatch(/doppelter Abstand/);
    expect(suggestFollowUp({ ...c, status: "termin", priority: "hoch" }, T)?.days).toBe(1);
    expect(suggestFollowUp({ ...c, status: "nein" }, T)?.days).toBe(90);
  });
});

describe("CSV der Namensliste", () => {
  it("sieben Listenspalten zuerst, Kontaktstopp mit Datum", () => {
    const c = setStop(normalizeContact({ name: "Erika", reach: "0171", potential: "vp", nextStep: "=SUMME(A1)" }), true, "2026-12-06");
    const rows = contactsCsvRows([c]);
    expect(rows[0].slice(0, 7)).toEqual(["Name", "Kontaktmöglichkeit", "Potenzial", "Priorität", "Status", "Nächste Aktion", "Follow-up"]);
    expect(rows[1]).toContain("ja, seit 2026-12-06");
    expect(rows[1][2]).toBe("Vertriebspartner");
  });
});
