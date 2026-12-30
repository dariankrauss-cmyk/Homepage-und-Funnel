import { beforeEach, describe, expect, it, vi } from "vitest";

/** Ein Browser-Speicher zum Anfassen: kann voll sein und fremde Tabs nachahmen. */
function fakeBrowser() {
  const items = new Map<string, string>();
  const state = { full: false };
  const storage = {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (state.full) throw new DOMException("Speicher voll", "QuotaExceededError");
      items.set(k, v);
    },
    removeItem: (k: string) => void items.delete(k),
  };
  const handlers = new Set<(e: { key: string | null }) => void>();
  const win = {
    addEventListener: vi.fn((type: string, fn: (e: { key: string | null }) => void) => type === "storage" && handlers.add(fn)),
    removeEventListener: vi.fn((type: string, fn: (e: { key: string | null }) => void) => type === "storage" && handlers.delete(fn)),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", win);
  return {
    state, items, win, handlers,
    /** Ein anderer Tab schreibt und der Browser meldet es. */
    otherTabWrites(fn: (o: { data: { days: Record<string, { counts: Record<string, number> }> } }) => void) {
      const o = JSON.parse(items.get("cockpit-v1")!);
      fn(o);
      items.set("cockpit-v1", JSON.stringify(o));
      for (const h of handlers) h({ key: "cockpit-v1" });
    },
  };
}

async function freshStore() {
  vi.resetModules();
  return import("./local");
}

const D = "2026-12-06";

describe("Speicher auf dem Gerät", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("legt beim ersten Start die Standard-Aufgaben an und speichert", async () => {
    const b = fakeBrowser();
    const store = await freshStore();
    const s = store.getSnapshot()!;
    expect(s.saveFailed).toBe(false);
    expect(s.state.data.versions.length).toBeGreaterThan(0);
    expect(b.items.has(store.STORAGE_KEY)).toBe(true);
  });

  it("stempelt jede Änderung und stellt sie in die Warteschlange", async () => {
    fakeBrowser();
    const store = await freshStore();
    store.bump(D, "online", 1);
    const s = store.getSnapshot()!.state;
    expect(s.outbox).toContain(`day:${D}`);
    expect(s.stamps[`day:${D}`].deviceId).toBe(s.deviceId);
  });

  it("hält Haken-Aufgaben zwischen 0 und 1", async () => {
    fakeBrowser();
    const store = await freshStore();
    store.bump(D, "sport", 1);
    store.bump(D, "sport", 1);
    expect(store.getSnapshot()!.state.data.days[D].counts.sport).toBe(1);
    store.bump(D, "sport", -5);
    expect(store.getSnapshot()!.state.data.days[D].counts.sport).toBeUndefined();
  });

  it("Fehler 3: scheitert das Speichern, gehen weitere Eingaben nicht verloren und werden nachgeholt", async () => {
    const b = fakeBrowser();
    const store = await freshStore();
    store.getSnapshot();
    b.state.full = true;
    store.bump(D, "online", 1);
    store.bump(D, "online", 1);
    expect(store.getSnapshot()!.saveFailed).toBe(true);
    expect(store.getSnapshot()!.state.data.days[D].counts.online).toBe(2);
    b.state.full = false;
    store.bump(D, "online", 1);
    expect(store.getSnapshot()!.saveFailed).toBe(false);
    expect(JSON.parse(b.items.get(store.STORAGE_KEY)!).data.days[D].counts.online).toBe(3);
  });

  it("liest vor jeder Änderung den neuesten Stand, damit ein zweiter Tab nichts überschreibt", async () => {
    const b = fakeBrowser();
    const store = await freshStore();
    store.bump(D, "online", 1);
    b.otherTabWrites((o) => {
      o.data.days[D].counts.calls = 2;
    });
    store.bump(D, "online", 1);
    const saved = JSON.parse(b.items.get(store.STORAGE_KEY)!).data.days[D].counts;
    expect(saved).toEqual({ online: 2, calls: 2 });
  });

  it("übernimmt Änderungen aus anderen Tabs, aber nicht über ungespeicherte Eingaben hinweg", async () => {
    const b = fakeBrowser();
    const store = await freshStore();
    const seen = vi.fn();
    const off = store.subscribe(seen);
    store.bump(D, "online", 1);
    b.otherTabWrites((o) => {
      o.data.days[D].counts.calls = 2;
    });
    expect(store.getSnapshot()!.state.data.days[D].counts.calls).toBe(2);
    b.state.full = true;
    store.bump(D, "online", 1);
    b.state.full = false;
    b.otherTabWrites((o) => {
      o.data.days[D].counts.calls = 3;
    });
    expect(store.getSnapshot()!.state.data.days[D].counts.online).toBe(2);
    expect(seen).toHaveBeenCalled();
    off();
  });

  it("meldet sich mit derselben Funktion ab, mit der es sich angemeldet hat", async () => {
    const b = fakeBrowser();
    const store = await freshStore();
    const off1 = store.subscribe(() => {});
    const off2 = store.subscribe(() => {});
    off1();
    expect(b.win.removeEventListener).not.toHaveBeenCalled();
    off2();
    expect(b.win.addEventListener).toHaveBeenCalledTimes(1);
    expect(b.win.removeEventListener.mock.calls[0][1]).toBe(b.win.addEventListener.mock.calls[0][1]);
    expect(b.handlers.size).toBe(0);
  });

  it("nimmt bei der Übernahme neue Kontakte in die Warteschlange auf", async () => {
    fakeBrowser();
    const store = await freshStore();
    const sum = store.importBackup({ app: "praelux-planung", npl: [{ vn: "Ada", nn: "Muster" }] });
    expect(sum.newContacts).toBe(1);
    const s = store.getSnapshot()!.state;
    expect(s.outbox).toContain(`contact:${s.data.contacts[0].id}`);
  });

  describe("Rückmeldungen und Abschluss", () => {
    it("zählt Rückmeldungen je Tag; 0 entfernt den Eintrag", async () => {
      fakeBrowser();
      const store = await freshStore();
      store.setResponses(D, 3.6);
      let s = store.getSnapshot()!.state;
      expect(s.data.days[D].responses).toBe(4);
      expect(s.outbox).toContain(`day:${D}`);
      store.setResponses(D, -2);
      s = store.getSnapshot()!.state;
      expect(s.data.days[D]).not.toHaveProperty("responses");
    });

    it("speichert Werte eigener Felder unter ihrer Kennung, nie unter einer kaputten", async () => {
      fakeBrowser();
      const store = await freshStore();
      store.setExtra(D, "xpolicen0001", 2);
      store.setExtra(D, "kein gültiger Schlüssel", 5);
      expect(store.getSnapshot()!.state.data.days[D].extra).toEqual({ xpolicen0001: 2 });
      store.setExtra(D, "xpolicen0001", 0);
      expect(store.getSnapshot()!.state.data.days[D]).not.toHaveProperty("extra");
    });

    it("legt eigene Felder an, entfernt sie ohne Werte zu verlieren und holt sie zurück", async () => {
      fakeBrowser();
      const store = await freshStore();
      const added = store.addClosingField("  Policen ")!;
      expect(added).toMatchObject({ revived: false });
      let s = store.getSnapshot()!.state;
      expect(s.data.closing.extra).toEqual([{ id: added.id, name: "Policen" }]);
      expect(s.outbox).toContain("closing");
      const stamp = s.stamps.closing;

      // Doppelt oder leer: nichts passiert, auch kein neuer Stempel (später gestempelt hätte eine neue Zeit).
      const later = vi.spyOn(Date, "now").mockReturnValue(stamp.updatedAt + 60_000);
      expect(store.addClosingField("policen")).toBeNull();
      expect(store.addClosingField("   ")).toBeNull();
      expect(store.removeClosingField("xunbekannt01")).toBeNull();
      expect(store.getSnapshot()!.state.stamps.closing.updatedAt).toBe(stamp.updatedAt);
      later.mockRestore();

      store.setExtra(D, added.id, 3);
      const gone = store.removeClosingField(added.id)!;
      expect(gone).toEqual({ field: { id: added.id, name: "Policen" }, at: 0 });
      s = store.getSnapshot()!.state;
      expect(s.data.closing.extra).toEqual([]);
      expect(s.data.days[D].extra).toEqual({ [added.id]: 3 });
      expect(store.removeClosingField(added.id)).toBeNull();

      // Rückgängig: an denselben Platz, mit denselben Werten.
      store.restoreClosingField(gone.field, gone.at);
      expect(store.getSnapshot()!.state.data.closing.extra).toEqual([gone.field]);

      // Später wieder entfernt und unter demselben Namen neu angelegt: dieselbe Kennung, dieselben Zahlen.
      store.removeClosingField(added.id);
      expect(store.addClosingField("POLICEN")).toEqual({ id: added.id, revived: true });
      s = store.getSnapshot()!.state;
      expect(s.data.closing.extra).toEqual([{ id: added.id, name: "POLICEN" }]);
      expect(s.data.closing.removed).toEqual([]);
    });

    it("benennt feste und eigene Felder um, ohne Namen doppelt zu vergeben", async () => {
      fakeBrowser();
      const store = await freshStore();
      store.setClosingName("clients", "Kunden");
      const f = store.addClosingField("Verträge")!;
      store.renameClosingField(f.id, "Policen");
      store.setClosingName("partners", "kunden");
      let c = store.getSnapshot()!.state.data.closing;
      expect(c.names).toEqual({ clients: "Kunden" });
      expect(c.extra).toEqual([{ id: f.id, name: "Policen" }]);
      store.setClosingName("clients", "");
      c = store.getSnapshot()!.state.data.closing;
      expect(c.names).toEqual({});
    });
  });

  describe("Eigene Felder unter Gesundheit und Entwicklung", () => {
    const T = "2026-12-30";
    const ids = (store: Awaited<ReturnType<typeof freshStore>>, day: string) =>
      store.getSnapshot()!.state.data.versions.filter((v) => v.validFrom <= day).map((v) => v.id);

    it("legt ein Feld ab heute an, lehnt Doppeltes ab und nimmt es mit Rückgängig samt Werten zurück", async () => {
      fakeBrowser();
      const store = await freshStore();
      const r = store.addOwnTask({ name: " Meditation ", category: "gesundheit" }, T);
      if (!r.ok) throw new Error("nicht angelegt");
      expect(r).toMatchObject({ name: "Meditation", revived: false, before: [] });
      let s = store.getSnapshot()!.state;
      expect(s.data.versions.filter((v) => v.id === r.id)).toEqual([
        expect.objectContaining({ name: "Meditation", kind: "check", category: "gesundheit", validFrom: T, archived: false }),
      ]);
      expect(ids(store, "2026-12-29")).not.toContain(r.id);
      expect(s.outbox).toContain("tasks");
      const stamp = s.stamps.tasks;

      // Doppelt oder leer: nichts gespeichert, kein neuer Stempel.
      const later = vi.spyOn(Date, "now").mockReturnValue(stamp.updatedAt + 60_000);
      expect(store.addOwnTask({ name: "MEDITATION", category: "entwicklung" }, T)).toMatchObject({ ok: false, reason: "taken", existing: { id: r.id } });
      expect(store.addOwnTask({ name: "  ", category: "gesundheit" }, T)).toEqual({ ok: false, reason: "empty" });
      expect(store.getSnapshot()!.state.stamps.tasks.updatedAt).toBe(stamp.updatedAt);
      later.mockRestore();

      // Heute abgehakt, dann Rückgängig: Feld und Haken sind weg, die anderen Werte bleiben.
      store.toggleCheck(T, r.id);
      store.bump(T, "online", 2);
      store.undoOwnTask(r.id, r.before);
      s = store.getSnapshot()!.state;
      expect(s.data.versions.some((v) => v.id === r.id)).toBe(false);
      expect(s.data.days[T].counts).toEqual({ online: 2 });
      expect(s.outbox).toContain(`day:${T}`);
    });

    it("holt eine archivierte Aufgabe gleichen Namens zurück; Rückgängig stellt den alten Stand wieder her", async () => {
      fakeBrowser();
      const store = await freshStore();
      const list = store.getSnapshot()!.state.data.versions.map(({ validFrom: _v, position: _p, ...t }) => t);
      store.saveTasks(list.filter((t) => t.id !== "lernen"), "2026-12-01");
      store.toggleCheck("2026-11-30", "lernen");
      const archived = store.getSnapshot()!.state.data.versions.filter((v) => v.id === "lernen");
      expect(archived.at(-1)).toMatchObject({ archived: true, validFrom: "2026-12-01" });

      const r = store.addOwnTask({ name: "weiterbildung", category: "entwicklung", target: 2 }, T);
      if (!r.ok) throw new Error("nicht zurückgeholt");
      expect(r).toMatchObject({ id: "lernen", revived: true, before: archived });
      const now = store.getSnapshot()!.state;
      expect(now.data.versions.filter((v) => v.id === "lernen").at(-1)).toMatchObject({
        name: "weiterbildung", kind: "count", target: 2, archived: false, validFrom: T,
      });

      // Rückgängig: wieder archiviert, der frühere Haken bleibt.
      store.undoOwnTask(r.id, r.before);
      const back = store.getSnapshot()!.state;
      expect(back.data.versions.filter((v) => v.id === "lernen")).toEqual(archived);
      expect(back.data.days["2026-11-30"].counts.lernen).toBe(1);
    });
  });

  describe("Umstellung von der früheren Namensliste", () => {
    const old = (migrated?: string[]) => ({
      schema: 1, deviceId: "dev-alt", stamps: {}, outbox: [], ...(migrated ? { migrated } : {}),
      data: {
        versions: [], goals: {}, reflections: {},
        days: { "2026-12-01": { counts: { calls: 4 } }, "2026-12-02": { counts: {}, responses: 7 } },
        contacts: [
          { id: "k1", name: "Mara Beispiel", status: "gespraech", history: [{ date: "2026-12-01", text: "Status: Kontaktiert → Im Gespräch" }] },
          { id: "k2", name: "Jonas Muster", status: "termin", history: [{ date: "2026-12-02", text: "Status: Neu → Termin vereinbart" }] },
        ],
      },
    });

    it("übernimmt Rückmeldungen einmal in die Tage, stempelt sie und behält die Kontakte", async () => {
      const b = fakeBrowser();
      b.items.set("cockpit-v1", JSON.stringify(old()));
      const store = await freshStore();
      const s = store.getSnapshot()!.state;
      expect(s.data.days["2026-12-01"]).toEqual({ counts: { calls: 4 }, responses: 1 });
      // Schon gezählte Rückmeldungen bleiben, wie sie sind.
      expect(s.data.days["2026-12-02"].responses).toBe(7);
      expect(s.outbox).toEqual(["day:2026-12-01"]);
      expect(s.stamps["day:2026-12-01"].deviceId).toBe("dev-alt");
      expect(s.migrated).toEqual(["npl-responses"]);
      expect(s.data.contacts.map((c) => c.name)).toEqual(["Mara Beispiel", "Jonas Muster"]);
      expect(JSON.parse(b.items.get("cockpit-v1")!).migrated).toEqual(["npl-responses"]);
    });

    it("rechnet nach der Umstellung nichts neu, auch wenn du die Zahl änderst", async () => {
      const b = fakeBrowser();
      b.items.set("cockpit-v1", JSON.stringify(old()));
      let store = await freshStore();
      store.setResponses("2026-12-01", 0);
      store = await freshStore();
      expect(store.getSnapshot()!.state.data.days["2026-12-01"]).not.toHaveProperty("responses");
      // Ein Stand, der schon umgestellt ist, bleibt unberührt.
      b.items.set("cockpit-v1", JSON.stringify(old(["npl-responses"])));
      store = await freshStore();
      expect(store.getSnapshot()!.state.data.days["2026-12-01"]).toEqual({ counts: { calls: 4 } });
    });

    it("ein neuer Speicher gilt als umgestellt", async () => {
      fakeBrowser();
      const store = await freshStore();
      expect(store.getSnapshot()!.state.migrated).toEqual(["npl-responses"]);
    });
  });

  describe("Ziele und Reflexionen", () => {
    it("setzt einzelne Zielwerte, rundet Stückzahlen und behält Cent beim Umsatz", async () => {
      fakeBrowser();
      const store = await freshStore();
      store.setGoal("2026-12", "appointments", 10.6);
      store.setGoal("2026-12", "revenue", 1234.567);
      store.setGoal("2026", "clients", -3);
      const s = store.getSnapshot()!.state;
      expect(s.data.goals["2026-12"]).toEqual({ appointments: 11, clients: 0, partners: 0, revenue: 1234.57 });
      expect(s.data.goals["2026"].clients).toBe(0);
      expect(s.outbox).toEqual(expect.arrayContaining(["goal:2026-12", "goal:2026"]));
    });

    it("speichert Profilangaben getrimmt als einen Datensatz für den Abgleich", async () => {
      const b = fakeBrowser();
      const store = await freshStore();
      store.setProfileField("firstName", "  Mara ");
      store.setProfileField("birthday", "1990-05-12");
      store.setProfilePermits(["34f", "34d"]);
      let s = store.getSnapshot()!.state;
      expect(s.data.profile).toEqual({ firstName: "Mara", birthday: "1990-05-12", permits: ["34d", "34f"] });
      expect(s.outbox).toContain("profile");
      expect(s.stamps.profile).toBeDefined();
      // Leeren entfernt die Angabe; die Sicherung enthält das Profil.
      store.setProfileField("birthday", "");
      s = store.getSnapshot()!.state;
      expect(s.data.profile).toEqual({ firstName: "Mara", permits: ["34d", "34f"] });
      expect(JSON.parse(store.exportBackup()).profile).toEqual({ firstName: "Mara", permits: ["34d", "34f"] });
      // Ein älterer Stand ohne Profil wird ohne Fehler gelesen.
      const o = JSON.parse(b.items.get("cockpit-v1")!);
      delete o.data.profile;
      b.items.set("cockpit-v1", JSON.stringify(o));
      const again = await freshStore();
      expect(again.getSnapshot()!.state.data.profile).toEqual({});
    });

    it("speichert Rückblicke und entfernt leere, der Schlüssel bleibt für den Abgleich", async () => {
      fakeBrowser();
      const store = await freshStore();
      store.setReflection("2026-W49", "Mehr Calls");
      expect(store.getSnapshot()!.state.data.reflections["2026-W49"]).toBe("Mehr Calls");
      store.setReflection("2026-W49", "   ");
      const s = store.getSnapshot()!.state;
      expect(s.data.reflections).toEqual({});
      expect(s.outbox).toContain("reflection:2026-W49");
    });
  });
});
