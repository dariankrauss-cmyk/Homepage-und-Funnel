import { describe, expect, it } from "vitest";
import { BACKUP_VERSION, BackupError, mergeBackup, readBackup, withLegacyResponses, writeBackup } from "./backup";
import { normalizeContact } from "./contacts";
import { dayPerf } from "./performance";
import { tasksOn } from "./tasks";

describe("Übernahme der JSON-Sicherung", () => {
  it("Planungstabelle (Version 2): Zähler-Listen werden auf Aufgaben-Kennungen abgebildet", () => {
    // Position 1 = calls (Soll 3), Position 5 = online (Soll 10)
    const { data, stats } = readBackup({
      app: "praelux-planung",
      days: { "2026-10-01": { t: [1, 3, 0, 0, 0, 10, 0, 0, 0, 0], note: "gut" } },
      npl: [{ vn: "Max", nn: "Muster", pot: "Vertriebspartner", prio: "Hoch", term: "Ja" }],
    });
    expect(stats).toMatchObject({ days: 1, contacts: 1, tasks: 10 });
    expect(data.days["2026-10-01"]).toEqual({ counts: { gym: 1, calls: 3, online: 10 }, note: "gut" });
    expect(data.contacts[0]).toMatchObject({ name: "Max Muster", potential: "vp", priority: "hoch", status: "termin" });
    expect(tasksOn(data.versions, "2026-10-01").map((t) => t.id)).toContain("calls");
  });

  it("Prototyp (Version 3) mit Fassungen als {items}", () => {
    const { data } = readBackup({
      app: "praelux-cockpit", v: 3,
      tasks: [{ id: "a", n: "A", s: 5, k: "count" }],
      revs: {
        "1900-01-01": { items: [{ id: "a", n: "A", s: 10, k: "count" }] },
        "2026-11-15": { items: [{ id: "a", n: "A", s: 5, k: "count" }] },
      },
      days: {
        "2026-11-01": { c: { a: 5 }, term: { online: 1, calls: 0 }, mand: 1, umsatz: 900, rest: false },
        "2026-11-20": { c: { a: 5 } },
      },
      goals: { "2026-11": { term: 10, umsatz: 5000 } },
      refl: { "2026-W45": "läuft", "M2026-11": { t: "ok" } },
    });
    const L = { versions: data.versions, days: data.days };
    expect(dayPerf(L, "2026-11-01")).toBe(0.5);
    expect(dayPerf(L, "2026-11-20")).toBe(1);
    expect(data.days["2026-11-01"]).toEqual({ counts: { a: 5 }, appointments: { online: 1 }, clients: 1, revenue: 900 });
    expect(data.goals["2026-11"]).toEqual({ appointments: 10, clients: 0, partners: 0, revenue: 5000 });
    expect(data.reflections).toEqual({ "2026-W45": "läuft", "M2026-11": "ok" });
  });

  it("eigene Sicherung: hin und zurück ohne Verlust", () => {
    const first = readBackup({ app: "praelux-planung", days: { "2026-10-01": { c: { calls: 2 } } }, npl: [{ name: "A" }] }).data;
    const again = readBackup(JSON.parse(JSON.stringify(writeBackup(first)))).data;
    expect(again).toEqual(first);
  });

  it("fremde Dateien werden abgelehnt", () => {
    expect(() => readBackup({ app: "irgendwas" })).toThrow(BackupError);
    expect(() => readBackup(null)).toThrow(BackupError);
  });

  it("beim Zusammenführen werden vorhandene Namen übersprungen", () => {
    const cur = readBackup({ app: "praelux-planung", npl: [{ name: "Erika" }] }).data;
    const inc = readBackup({ app: "praelux-planung", npl: [{ name: "erika" }, { name: "Max" }] }).data;
    const { data, newContacts } = mergeBackup(cur, inc);
    expect(newContacts).toBe(1);
    expect(data.contacts.map((c) => c.name)).toEqual(["Erika", "Max"]);
  });
});

describe("Rückmeldungen und Begriffe in der Sicherung (Version 2)", () => {
  const history = (date: string) => [{ date, text: "Status: Kontaktiert → Im Gespräch" }];

  it("übernimmt Rückmeldungen aus dem Verlauf älterer Sicherungen in die Tageswerte", () => {
    const { data } = readBackup({
      app: "praelux-planung",
      days: { "2026-10-01": { c: { calls: 2 } } },
      npl: [
        { name: "Mara Beispiel", status: "gespraech", history: history("2026-10-01") },
        { name: "Jonas Muster", status: "termin", history: history("2026-10-01") },
        { name: "Lea Probe", status: "termin", history: history("2026-10-03") },
      ],
    });
    expect(data.days["2026-10-01"]).toEqual({ counts: { calls: 2 }, responses: 2 });
    expect(data.days["2026-10-03"]).toEqual({ counts: {}, responses: 1 });
    // Die Kontakte selbst bleiben erhalten.
    expect(data.contacts.map((c) => c.name)).toEqual(["Mara Beispiel", "Jonas Muster", "Lea Probe"]);
  });

  it("rechnet bei eigenen Sicherungen ab Version 2 nichts doppelt", () => {
    const first = readBackup({ app: "praelux-planung", npl: [{ name: "Mara Beispiel", status: "gespraech", history: history("2026-10-01") }] }).data;
    const file = JSON.parse(JSON.stringify(writeBackup(first)));
    expect(file.v).toBe(BACKUP_VERSION);
    // Jemand hat die Rückmeldungen danach in der Tagesplanung auf 0 gesetzt: Das bleibt so.
    delete file.days["2026-10-01"].responses;
    expect(readBackup(file).data.days["2026-10-01"]?.responses).toBeUndefined();
    // Eine eigene Sicherung ohne Versionsnummer (vor Version 2) bekommt sie aus dem Verlauf.
    expect(readBackup({ ...file, v: undefined }).data.days["2026-10-01"]?.responses).toBe(1);
  });

  it("lässt schon gezählte Rückmeldungen eines Tages stehen", () => {
    const days = withLegacyResponses({ "2026-10-01": { counts: {}, responses: 5 } }, [
      normalizeContact({ name: "A", history: history("2026-10-01") }),
      normalizeContact({ name: "B", history: history("2026-10-02") }),
    ]);
    expect(days["2026-10-01"].responses).toBe(5);
    expect(days["2026-10-02"].responses).toBe(1);
    const same = { "2026-10-01": { counts: {} } };
    expect(withLegacyResponses(same, [])).toBe(same);
  });

  it("sichert Rückmeldungen, eigene Felder und Begriffe ohne Verlust", () => {
    const { data, stats } = readBackup({
      app: "cockpit", v: 2,
      days: { "2026-12-01": { counts: { calls: 3 }, responses: 4, clients: 1, extra: { xpolicen0001: 2, "kein gültiger Schlüssel": 9, xneg00000001: -1 } } },
      closing: { names: { clients: "Kunden", partners: "" }, extra: [{ id: "xpolicen0001", name: "Policen" }], removed: [] },
    });
    expect(data.days["2026-12-01"]).toEqual({ counts: { calls: 3 }, responses: 4, clients: 1, extra: { xpolicen0001: 2 } });
    expect(data.closing).toEqual({ names: { clients: "Kunden" }, extra: [{ id: "xpolicen0001", name: "Policen" }], removed: [] });
    expect(stats.closing).toBe(2);
    expect(readBackup(JSON.parse(JSON.stringify(writeBackup(data)))).data).toEqual(data);
  });

  it("führt Begriffe je Feld zusammen und behält Werte von Feldern, die nicht mehr passen", () => {
    const cur = readBackup({
      app: "cockpit", v: 2,
      closing: { names: { clients: "Kunden" }, extra: [{ id: "xa0000000001", name: "Policen" }, { id: "xb0000000001", name: "Verträge" }] },
    }).data;
    const inc = readBackup({
      app: "cockpit", v: 2,
      closing: {
        names: { partners: "Partner" },
        extra: [{ id: "xc0000000001", name: "Aufträge" }, { id: "xd0000000001", name: "Empfehlungen" }, { id: "xe0000000001", name: "Finanzierungen" }],
      },
    }).data;
    const { data } = mergeBackup(cur, inc);
    expect(data.closing.names).toEqual({ clients: "Kunden", partners: "Partner" });
    expect(data.closing.extra.map((f) => f.name)).toEqual(["Policen", "Verträge", "Aufträge", "Empfehlungen"]);
    // Das fünfte Feld passt nicht mehr, kommt aber unter seinem Namen zurück.
    expect(data.closing.removed.map((f) => f.name)).toEqual(["Finanzierungen"]);
  });
});
