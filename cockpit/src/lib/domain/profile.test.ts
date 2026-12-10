import { describe, expect, it } from "vitest";
import { mergeBackup, readBackup, writeBackup } from "./backup";
import {
  filledIn, fmtDate, fullName, initials, moveWidget, normalizeProfile, normalizeWidgets, profileLink, PROFILE_WIDGET_IDS,
  setWidgetHidden, sinceLabel, suggestedWidgets, withField, withPermits,
} from "./profile";

describe("Profilangaben", () => {
  it("übernimmt nur bekannte Felder, kürzt zu lange Angaben und lässt leere weg", () => {
    const p = normalizeProfile({
      firstName: "Mara", lastName: "  ", city: "Köln", unbekannt: "x", phone: 42,
      birthday: "1990-02-30", since: "2021-03-15", zip: "1234567890123",
      permits: ["34f", "34d", "99z", "34d"],
    });
    expect(p).toEqual({ firstName: "Mara", city: "Köln", since: "2021-03-15", zip: "1234567890", permits: ["34d", "34f"] });
    expect(normalizeProfile(null)).toEqual({});
    expect(normalizeProfile(["Mara"])).toEqual({});
  });

  it("trimmt nicht beim Lesen, damit ein Leerzeichen beim Tippen nicht verschwindet", () => {
    expect(normalizeProfile({ about: "Ich bin " }).about).toBe("Ich bin ");
  });

  it("setzt Felder getrimmt, entfernt leere und lehnt ungültige Daten ab", () => {
    let p = withField({}, "firstName", "  Mara ");
    expect(p).toEqual({ firstName: "Mara" });
    p = withField(p, "firstName", "   ");
    expect(p).toEqual({});
    expect(withField({ birthday: "1990-05-12" }, "birthday", "12.05.1990")).toEqual({});
    expect(withField({}, "birthday", "1990-05-12")).toEqual({ birthday: "1990-05-12" });
  });

  it("ordnet Erlaubnisse und entfernt sie, wenn keine gewählt ist", () => {
    expect(withPermits({}, ["34i", "34c", "x"]).permits).toEqual(["34c", "34i"]);
    expect(withPermits({ permits: ["34d"] }, [])).toEqual({});
  });

  it("zählt Angaben je Bereich; Erlaubnisse zählen als eine", () => {
    const p = { firstName: "Mara", email: "mara@beispiel.de", phone: "0221 123", register: "D-1", permits: ["34d" as const, "34f" as const] };
    expect(filledIn(p, null)).toBe(1);
    expect(filledIn(p, "kontakt")).toBe(2);
    expect(filledIn(p, "zulassung")).toBe(2);
    expect(filledIn(p, "notizen")).toBe(0);
  });

  it("bildet Name und Initialen, auch mit Umlauten und ohne Nachnamen", () => {
    expect(fullName({ firstName: "Ömer", lastName: "Çelik" })).toBe("Ömer Çelik");
    expect(initials({ firstName: "ömer", lastName: "çelik" })).toBe("ÖÇ");
    expect(initials({ firstName: "Mara" })).toBe("M");
    expect(initials({})).toBe("");
  });
});

describe("Links aus Angaben", () => {
  it("macht nur sichere Links: https, http, mailto und tel", () => {
    expect(profileLink("email", "mara@beispiel.de")).toBe("mailto:mara@beispiel.de");
    expect(profileLink("email", "keine adresse")).toBeNull();
    expect(profileLink("phone", "+49 (221) 123 45")).toBe("tel:+4922112345");
    expect(profileLink("phone", "12")).toBeNull();
    expect(profileLink("website", "www.beispiel.de")).toBe("https://www.beispiel.de/");
    expect(profileLink("website", "https://beispiel.de/kontakt")).toBe("https://beispiel.de/kontakt");
    expect(profileLink("website", "javascript:alert(1)")).toBeNull();
    expect(profileLink("website", "data:text/html,x")).toBeNull();
    expect(profileLink("linkedin", "javascript:alert(1)")).toBeNull();
    expect(profileLink("firstName", "www.beispiel.de")).toBeNull();
  });

  it("macht aus @Namen die Profiladresse der Plattform", () => {
    expect(profileLink("instagram", "@mara.beispiel")).toBe("https://www.instagram.com/mara.beispiel");
    expect(profileLink("tiktok", "@mara")).toBe("https://www.tiktok.com/@mara");
    expect(profileLink("youtube", "mara")).toBe("https://www.youtube.com/@mara");
    expect(profileLink("linkedin", "https://www.linkedin.com/in/mara-beispiel")).toBe("https://www.linkedin.com/in/mara-beispiel");
    expect(profileLink("xing", "mara beispiel")).toBeNull();
  });

  it("liest einen Namen mit Punkt als Namen, eine Angabe mit www. oder Pfad als Adresse", () => {
    expect(profileLink("instagram", "mara.beispiel")).toBe("https://www.instagram.com/mara.beispiel");
    expect(profileLink("linkedin", "linkedin.com/in/mara")).toBe("https://linkedin.com/in/mara");
    expect(profileLink("xing", "www.xing.com/profile/Mara_Beispiel")).toBe("https://www.xing.com/profile/Mara_Beispiel");
    expect(profileLink("facebook", "www.")).toBeNull();
  });
});

describe("Datumsangaben", () => {
  it("schreibt Daten aus und nennt die Dauer seit dem Start", () => {
    expect(fmtDate("1990-05-12")).toBe("12. Mai 1990");
    expect(sinceLabel("2021-03-15", "2026-12-06")).toBe("seit 5 Jahren");
    expect(sinceLabel("2025-12-06", "2026-12-06")).toBe("seit 1 Jahr");
    expect(sinceLabel("2026-05-10", "2026-12-06")).toBe("seit 6 Monaten");
    expect(sinceLabel("2026-11-06", "2026-12-06")).toBe("seit 1 Monat");
    expect(sinceLabel("2026-12-01", "2026-12-06")).toBe("seit diesem Monat");
    expect(sinceLabel("2027-01-01", "2026-12-06")).toBeNull();
  });
});

describe("Bereiche (Widgets)", () => {
  it("schlägt je Tätigkeit passende Bereiche vor, die übrigen ausgeblendet", () => {
    const fb = suggestedWidgets("finanzberater");
    expect(fb.filter((w) => !w.hidden).map((w) => w.id)).toEqual(["kontakt", "beruf", "zulassung", "ziele"]);
    expect(fb.map((w) => w.id).sort()).toEqual([...PROFILE_WIDGET_IDS].sort());
    expect(suggestedWidgets("creator").filter((w) => !w.hidden).map((w) => w.id)).toEqual(["kontakt", "online", "ziele"]);
    expect(suggestedWidgets(null).filter((w) => !w.hidden).map((w) => w.id)).toEqual(["kontakt", "beruf", "ziele"]);
  });

  it("prüft die gespeicherte Anordnung: ohne Liste gilt der Vorschlag, Fehlendes kommt ausgeblendet dazu", () => {
    expect(normalizeWidgets(undefined)).toBeNull();
    const list = normalizeWidgets([{ id: "notizen" }, { id: "kontakt", hidden: true }, { id: "notizen", hidden: true }, { id: "fremd" }])!;
    expect(list.slice(0, 2)).toEqual([{ id: "notizen", hidden: false }, { id: "kontakt", hidden: true }]);
    expect(list).toHaveLength(PROFILE_WIDGET_IDS.length);
    expect(list.slice(2).every((w) => w.hidden)).toBe(true);
  });

  it("verschiebt und blendet aus, ohne etwas zu verlieren", () => {
    const base = suggestedWidgets(null);
    const moved = moveWidget(base, 2, 0);
    expect(moved.map((w) => w.id).slice(0, 3)).toEqual(["ziele", "kontakt", "beruf"]);
    expect(moveWidget(base, 0, 99)).toEqual(base);
    expect(setWidgetHidden(base, "kontakt", true).find((w) => w.id === "kontakt")!.hidden).toBe(true);
  });
});

describe("Profil in der Sicherung", () => {
  it("geht hin und zurück ohne Verlust", () => {
    const first = readBackup({ app: "cockpit", profile: { firstName: "Mara", why: "Freiheit", permits: ["34d"] } });
    expect(first.stats.profile).toBe(3);
    const again = readBackup(JSON.parse(JSON.stringify(writeBackup(first.data)))).data;
    expect(again.profile).toEqual({ firstName: "Mara", why: "Freiheit", permits: ["34d"] });
  });

  it("ältere Sicherungen ohne Profil bleiben gültig", () => {
    const { data, stats } = readBackup({ app: "praelux-planung", days: {} });
    expect(data.profile).toEqual({});
    expect(stats.profile).toBe(0);
  });

  it("beim Zusammenführen gelten die Angaben der Sicherung je Feld; Fehlendes bleibt", () => {
    const cur = readBackup({ app: "cockpit", profile: { firstName: "Mara", city: "Köln" } }).data;
    const inc = readBackup({ app: "cockpit", profile: { city: "Bonn", phone: "0228 1" } }).data;
    expect(mergeBackup(cur, inc).data.profile).toEqual({ firstName: "Mara", city: "Bonn", phone: "0228 1" });
  });
});
