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
});
