import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLANS, planLimits, type PlanId } from "./config";

/** Liest die Tarifgrenzen aus der Migration, wie sie die Datenbank durchsetzt. */
function sqlLimits() {
  const sql = readFileSync(new URL("../../../supabase/migrations/0002_saas.sql", import.meta.url), "utf8");
  const block = /insert into public\.plan_limits[^;]+;/.exec(sql)?.[0] ?? "";
  const rows = [...block.matchAll(/\('(\w+)',\s*(\d+),\s*(\w+),\s*(\w+),\s*(\w+),\s*(\w+)\)/g)];
  const n = (v: string) => (v === "null" ? null : Number(v));
  return Object.fromEntries(rows.map((r) => [r[1], { rank: Number(r[2]), tasks: n(r[3]), contacts: n(r[4]), historyDays: n(r[5]), themes: n(r[6]) }]));
}

describe("Tarifgrenzen in Datenbank und Code", () => {
  const sql = sqlLimits();

  it("kennt jeden Tarif in beiden", () => {
    expect(Object.keys(sql).sort()).toEqual(Object.keys(PLANS).sort());
  });

  for (const id of Object.keys(PLANS) as PlanId[]) {
    it(`${PLANS[id].name}: gleiche Grenzen und Reihenfolge`, () => {
      const { rank, ...limits } = sql[id];
      expect(rank).toBe(PLANS[id].rank);
      expect(limits).toEqual(planLimits(id));
    });
  }
});
