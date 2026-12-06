import { describe, expect, it } from "vitest";
import { mergeRemote, type Stamped } from "./merge";

type Rec = Stamped & { v: number };
const rec = (v: number, updatedAt: number, deviceId = "a"): Rec => ({ v, updatedAt, deviceId });

describe("Fehler 1: eine Server-Antwort löscht keine Eingaben", () => {
  it("ein Datensatz, der in der Antwort fehlt, bleibt erhalten", () => {
    const local = new Map([["2026-12-06", rec(4, 10)]]);
    const out = mergeRemote(local, new Map(), new Set());
    expect(out.get("2026-12-06")?.v).toBe(4);
  });
  it("ein älterer Serverstand überschreibt nichts", () => {
    const out = mergeRemote(new Map([["d", rec(4, 10)]]), new Map([["d", rec(3, 9, "b")]]), new Set());
    expect(out.get("d")?.v).toBe(4);
  });
  it("ein neuerer Serverstand gewinnt, außer der Eintrag wartet noch auf das Speichern", () => {
    const local = new Map([["d", rec(4, 10)], ["e", rec(1, 10)]]);
    const remote = new Map([["d", rec(7, 11, "b")], ["e", rec(9, 11, "b")]]);
    const out = mergeRemote(local, remote, new Set(["e"]));
    expect(out.get("d")?.v).toBe(7);
    expect(out.get("e")?.v).toBe(1);
  });
  it("neue Datensätze vom Server kommen dazu, Löschungen nur als Grabstein", () => {
    const out = mergeRemote(new Map([["x", rec(1, 1)]]), new Map([["y", rec(2, 5, "b")], ["x", { ...rec(1, 6, "b"), deleted: true }]]), new Set());
    expect(out.get("y")?.v).toBe(2);
    expect(out.get("x")?.deleted).toBe(true);
  });
});
