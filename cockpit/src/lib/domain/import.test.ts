import { describe, expect, it } from "vitest";
import { BackupError, mergeBackup, readBackup, writeBackup } from "./backup";
import { dayPerf } from "./performance";
import { parseContacts, parseCsv, parseNames, parseVcf } from "./phonebook";
import { tasksOn } from "./tasks";

describe("Telefonbuch-Parser", () => {
  it("vCard mit Quoted-Printable und gefalteten Zeilen", () => {
    const vcf = [
      "BEGIN:VCARD", "VERSION:2.1",
      "N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=BCrgen;;;",
      "TEL;CELL:+49 170 1234567",
      "END:VCARD",
      "BEGIN:VCARD", "VERSION:3.0",
      "FN:Schmidt, Anna",
      "item1.TEL:+49 171",
      " 7654321",
      "END:VCARD",
    ].join("\r\n");
    expect(parseVcf(vcf)).toEqual([
      { name: "Jürgen Müller", reach: "+49 170 1234567" },
      { name: "Anna Schmidt", reach: "+49 1717654321" },
    ]);
  });
  it("CSV im Google-Format", () => {
    const csv = 'First Name,Last Name,Phone 1 - Value\nErika,Mustermann,0170 1\n"Max ""M""",Muster,\n';
    expect(parseCsv(csv)).toEqual([
      { name: "Erika Mustermann", reach: "0170 1" },
      { name: 'Max "M" Muster', reach: "" },
    ]);
  });
  it("Namensliste mit Aufzählung und „Nachname, Vorname“", () => {
    expect(parseNames("1. Erika Mustermann\n- Muster, Max\n\n")).toEqual([
      { name: "Erika Mustermann", reach: "" },
      { name: "Max Muster", reach: "" },
    ]);
  });
  it("doppelte Namen fallen raus", () => {
    expect(parseContacts("Erika Mustermann\nerika  mustermann\nMax")).toHaveLength(2);
  });
});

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
