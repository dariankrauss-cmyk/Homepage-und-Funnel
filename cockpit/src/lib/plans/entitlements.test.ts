import { describe, expect, it } from "vitest";
import { FEATURE_IDS, PLANS, SELLABLE, isSoon, planFeatures, planLimits } from "./config";
import {
  canCreateResource, getEntitlements, getPlanLimit, getUpgradePlan, hasFeature, limitState, paidPlan, planDiff,
  type Subject,
} from "./entitlements";

const NOW = Date.parse("2026-12-06T10:00:00Z");
const sub = (o: Partial<Subject> = {}): Subject => ({ plan: "free", status: "none", ...o });
const days = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe("Tarif-Konfiguration", () => {
  it("hat die Preise in Cent und die Grenzen wie vorgegeben", () => {
    expect(PLANS.free.price.monthly).toBe(0);
    expect(PLANS.plus.price.monthly).toBe(1490);
    expect(PLANS.premium.price.monthly).toBe(2990);
    expect(planLimits("free")).toEqual({ tasks: 10, contacts: 30, historyDays: 30, themes: 2 });
    expect(planLimits("plus")).toEqual({ tasks: 25, contacts: 500, historyDays: 365, themes: 9 });
    expect(planLimits("premium")).toEqual({ tasks: null, contacts: null, historyDays: null, themes: null });
  });

  it("vererbt Funktionen nach oben", () => {
    const free = planFeatures("free");
    const plus = planFeatures("plus");
    const premium = planFeatures("premium");
    for (const f of free) expect(plus.has(f), f).toBe(true);
    for (const f of plus) expect(premium.has(f), f).toBe(true);
    expect(free.has("reports.pdf")).toBe(false);
    // Das eigene Dashboard gestaltet jede Person, auch in FREE; die Widgets selbst bleiben nach Tarif.
    expect(free.has("dashboard.customize")).toBe(true);
    expect(free.has("dashboard.advanced")).toBe(false);
    expect(plus.has("reports.pdf")).toBe(true);
    expect(plus.has("goal.simulator")).toBe(false);
    expect(premium.has("goal.simulator")).toBe(true);
  });

  it("vergibt jede Funktion an mindestens einen Tarif", () => {
    for (const f of FEATURE_IDS) expect(getUpgradePlan(f) ?? PLANS.team.features.includes(f), f).toBeTruthy();
  });

  it("verkauft TEAM und ENTERPRISE noch nicht, erbt aber schon richtig", () => {
    expect(SELLABLE).toEqual(["free", "plus", "premium"]);
    expect(planFeatures("team").has("goal.simulator")).toBe(true);
    expect(planLimits("team").contacts).toBeNull();
  });
});

describe("Freischaltungen", () => {
  it("gibt ohne Abonnement FREE", () => {
    const e = getEntitlements(sub(), NOW);
    expect(e.plan).toBe("free");
    expect(e.via).toBe("free");
    expect(hasFeature(e, "dashboard.basic")).toBe(true);
    expect(hasFeature(e, "reports.pdf")).toBe(false);
    expect(getPlanLimit(e, "contacts")).toBe(30);
  });

  it("schaltet mit aktivem oder Probe-Abonnement frei", () => {
    expect(getEntitlements(sub({ plan: "plus", status: "active" }), NOW).plan).toBe("plus");
    expect(getEntitlements(sub({ plan: "premium", status: "trialing" }), NOW).plan).toBe("premium");
  });

  it("hält den Zugang bei fehlgeschlagener Zahlung eine Woche, dann FREE", () => {
    const due = sub({ plan: "plus", status: "past_due", periodEnd: days(-2) });
    const e = getEntitlements(due, NOW);
    expect(e.plan).toBe("plus");
    expect(e.graceUntil).toBe(days(5));
    expect(getEntitlements(sub({ plan: "plus", status: "past_due", periodEnd: days(-8) }), NOW).plan).toBe("free");
    expect(getEntitlements(sub({ plan: "plus", status: "unpaid", periodEnd: days(3) }), NOW).plan).toBe("free");
    expect(getEntitlements(sub({ plan: "plus", status: "incomplete" }), NOW).plan).toBe("free");
  });

  it("lässt nach Kündigung bis zum Periodenende alles frei", () => {
    expect(paidPlan(sub({ plan: "premium", status: "canceled", periodEnd: days(10) }), NOW).plan).toBe("premium");
    expect(paidPlan(sub({ plan: "premium", status: "canceled", periodEnd: days(-1) }), NOW).plan).toBe("free");
  });

  it("berücksichtigt befristete Freischaltungen des Admins", () => {
    const beta = sub({ grants: [{ plan: "premium", until: days(30), reason: "Beta" }] });
    const e = getEntitlements(beta, NOW);
    expect(e.plan).toBe("premium");
    expect(e.paidPlan).toBe("free");
    expect(e.via).toBe("grant");
    const expired = sub({ grants: [{ plan: "premium", until: days(-1), reason: "Beta" }] });
    expect(getEntitlements(expired, NOW).plan).toBe("free");
    // Eine Freischaltung senkt nie: PREMIUM-Abo plus PLUS-Freischaltung bleibt PREMIUM.
    const both = sub({ plan: "premium", status: "active", grants: [{ plan: "plus", reason: "Kulanz" }] });
    expect(getEntitlements(both, NOW).plan).toBe("premium");
  });

  it("schaltet einzelne Funktionen je Person und global", () => {
    const one = sub({ grants: [{ features: ["goal.simulator"], reason: "Test" }] });
    expect(hasFeature(getEntitlements(one, NOW), "goal.simulator")).toBe(true);
    expect(hasFeature(getEntitlements(one, NOW), "forecasting")).toBe(false);
    const off = sub({ plan: "premium", status: "active", overrides: { "analytics.advanced": false } });
    expect(hasFeature(getEntitlements(off, NOW), "analytics.advanced")).toBe(false);
    const kill = sub({ plan: "premium", status: "active", flags: { "reports.pdf": false } });
    expect(hasFeature(getEntitlements(kill, NOW), "reports.pdf")).toBe(false);
    // Globaler Schalter schlägt auch die Freischaltung je Person.
    const both = sub({ plan: "premium", status: "active", overrides: { "reports.pdf": true }, flags: { "reports.pdf": false } });
    expect(hasFeature(getEntitlements(both, NOW), "reports.pdf")).toBe(false);
  });

  it("nennt den kleinsten Tarif mit einer Funktion", () => {
    expect(getUpgradePlan("dashboard.basic")).toBe("free");
    expect(getUpgradePlan("analytics.advanced")).toBe("plus");
    expect(getUpgradePlan("forecasting")).toBe("premium");
    expect(getUpgradePlan("team.roles")).toBeNull();
  });
});

describe("Grenzen und Downgrade", () => {
  const free = getEntitlements(sub(), NOW);
  const plus = getEntitlements(sub({ plan: "plus", status: "active" }), NOW);
  const premium = getEntitlements(sub({ plan: "premium", status: "active" }), NOW);

  it("erlaubt Neuanlagen bis zur Grenze", () => {
    expect(canCreateResource(free, "contacts", 29)).toBe(true);
    expect(canCreateResource(free, "contacts", 30)).toBe(false);
    expect(canCreateResource(plus, "contacts", 30)).toBe(true);
    expect(canCreateResource(premium, "contacts", 1_000_000)).toBe(true);
    expect(canCreateResource(free, "tasks", 9)).toBe(true);
    expect(canCreateResource(free, "tasks", 10)).toBe(false);
    expect(canCreateResource(plus, "tasks", 24)).toBe(true);
  });

  it("zeigt nach einem Downgrade Überschreitungen, ohne Daten anzufassen", () => {
    const s = limitState(free, "contacts", 42);
    expect(s).toEqual({ resource: "contacts", usage: 42, limit: 30, left: 0, over: true, canCreate: false, upgrade: "plus" });
    expect(limitState(plus, "contacts", 42).over).toBe(false);
    expect(limitState(plus, "tasks", 25).upgrade).toBe("premium");
    expect(limitState(premium, "tasks", 99)).toMatchObject({ limit: null, left: null, canCreate: true, upgrade: null });
  });

  it("beschreibt, was ein Wechsel ändert", () => {
    const down = planDiff("premium", "free");
    expect(down.lost).toContain("goal.simulator");
    expect(down.lost).toContain("reports.pdf");
    expect(down.gained).toEqual([]);
    const up = planDiff("free", "plus");
    expect(up.gained).toContain("analytics.advanced");
    expect(up.lost).toEqual([]);
  });
});

describe("Farbwelten je Tarif", async () => {
  const { allowedPalettes } = await import("../design/access");
  it("gibt FREE zwei, PLUS alle neun und PREMIUM zusätzlich die eigene", () => {
    const free = allowedPalettes(getEntitlements(sub(), NOW));
    expect([...free]).toEqual(["signature", "minimal"]);
    const plus = allowedPalettes(getEntitlements(sub({ plan: "plus", status: "active" }), NOW));
    expect(plus.size).toBe(9);
    expect(plus.has("custom")).toBe(false);
    const premium = allowedPalettes(getEntitlements(sub({ plan: "premium", status: "active" }), NOW));
    expect(premium.size).toBe(10);
    expect(premium.has("custom")).toBe(true);
  });

  it("nennt für jede gesperrte Farbwelt den kleinsten Tarif aus der Konfiguration", async () => {
    const { paletteUpgrade } = await import("../design/access");
    expect(paletteUpgrade("signature")).toBe("free");
    expect(paletteUpgrade("obsidian")).toBe("plus");
    expect(paletteUpgrade("custom")).toBe("premium");
  });
});

describe("Verlaufsgrenze", async () => {
  const { historyFrom, clampDates } = await import("./history");
  it("zeigt FREE 30 Tage, PREMIUM alles, ohne Daten zu löschen", () => {
    const free = getEntitlements(sub(), NOW);
    expect(historyFrom(free, "2026-12-06")).toBe("2026-11-07");
    expect(clampDates(["2026-11-06", "2026-11-07", "2026-12-06"], "2026-11-07")).toEqual(["2026-11-07", "2026-12-06"]);
    expect(historyFrom(getEntitlements(sub({ plan: "premium", status: "active" }), NOW), "2026-12-06")).toBeNull();
  });
});

describe("Angekündigte Funktionen", () => {
  it("nennt genau die Funktionen, die es noch nicht gibt; die Tarifseite verkauft sie nicht als enthalten", () => {
    expect(FEATURE_IDS.filter(isSoon)).toEqual(["cloud.sync"]);
    expect(isSoon("goal.simulator")).toBe(false);
  });
});
