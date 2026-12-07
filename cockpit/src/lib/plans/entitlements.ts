/**
 * Freischaltungen: die einzigen Funktionen, mit denen Browser und Server
 * prüfen, was jemand darf. Reine Rechnung ohne Speicherzugriff.
 *
 * Woher der Tarif kommt, ist nicht Sache dieser Datei. Der Server liest ihn
 * aus dem Abonnement (Stripe-Webhook schreibt es in die Datenbank) und aus
 * Freischaltungen des Admins und gibt dem Browser ein signiertes Ergebnis.
 */
import {
  FEATURES, PLAN_ORDER, PLANS, planFeatures, planLimits,
  type Feature, type Limits, type PlanId, type Resource,
} from "./config";

export type SubscriptionStatus = "none" | "active" | "trialing" | "past_due" | "canceled" | "incomplete" | "unpaid";

/** Manuelle Freischaltung durch den Admin (Beta, Kulanz, befristetes Premium). */
export interface Grant {
  plan?: PlanId;
  features?: Feature[];
  /** ISO-Zeitpunkt; ohne Angabe unbefristet. */
  until?: string | null;
  reason: string;
}

export interface Subject {
  plan: PlanId;
  status: SubscriptionStatus;
  /** Ende der bezahlten Periode (ISO). */
  periodEnd?: string | null;
  grants?: Grant[];
  /** Funktionen für genau diese Person an oder aus (Admin). */
  overrides?: Partial<Record<Feature, boolean>>;
  /** Globale Schalter: false nimmt eine Funktion für alle heraus. */
  flags?: Partial<Record<Feature, boolean>>;
}

export interface Entitlements {
  plan: PlanId;
  /** Tarif aus dem Abonnement, ohne Freischaltungen. */
  paidPlan: PlanId;
  status: SubscriptionStatus;
  features: Feature[];
  limits: Limits;
  /** Woher die Rechte stammen, für die Anzeige. */
  via: "subscription" | "grant" | "free";
  /** Zahlung fehlgeschlagen, Zugang läuft bis zur Klärung weiter. */
  graceUntil: string | null;
}

/** Zahlungsprobleme: so lange bleibt der Zugang, bevor auf FREE zurückgefallen wird. */
export const GRACE_DAYS = 7;
const DAY = 86_400_000;

const rank = (p: PlanId) => PLANS[p].rank;
const higher = (a: PlanId, b: PlanId) => (rank(a) >= rank(b) ? a : b);

function grantActive(g: Grant, now: number) {
  return !g.until || Date.parse(g.until) > now;
}

/** Welcher Tarif aus dem Abonnement gilt (ohne Freischaltungen). */
export function paidPlan(s: Subject, now = Date.now()): { plan: PlanId; graceUntil: string | null } {
  if (s.status === "active" || s.status === "trialing") return { plan: s.plan, graceUntil: null };
  if (s.status === "past_due" && s.periodEnd) {
    const until = Date.parse(s.periodEnd) + GRACE_DAYS * DAY;
    if (until > now) return { plan: s.plan, graceUntil: new Date(until).toISOString() };
  }
  // Gekündigt: bis zum Ende der bezahlten Zeit bleibt alles frei.
  if (s.status === "canceled" && s.periodEnd && Date.parse(s.periodEnd) > now) return { plan: s.plan, graceUntil: null };
  return { plan: "free", graceUntil: null };
}

export function getEntitlements(s: Subject, now = Date.now()): Entitlements {
  const paid = paidPlan(s, now);
  let plan = paid.plan;
  const extra = new Set<Feature>();
  let viaGrant = false;
  for (const g of s.grants ?? []) {
    if (!grantActive(g, now)) continue;
    if (g.plan && rank(g.plan) > rank(plan)) {
      plan = g.plan;
      viaGrant = true;
    }
    for (const f of g.features ?? []) extra.add(f);
  }
  const features = planFeatures(plan);
  for (const f of extra) features.add(f);
  for (const [f, on] of Object.entries(s.overrides ?? {}) as [Feature, boolean][]) {
    if (on) features.add(f);
    else features.delete(f);
  }
  for (const [f, on] of Object.entries(s.flags ?? {}) as [Feature, boolean][]) if (on === false) features.delete(f);
  return {
    plan,
    paidPlan: paid.plan,
    status: s.status,
    features: [...features].sort(),
    limits: planLimits(plan),
    via: viaGrant || (extra.size > 0 && paid.plan === "free") ? "grant" : paid.plan === "free" ? "free" : "subscription",
    graceUntil: paid.graceUntil,
  };
}

type Who = Subject | Entitlements;
const ent = (u: Who): Entitlements => ("limits" in u ? u : getEntitlements(u));

export function hasFeature(user: Who, feature: Feature): boolean {
  return ent(user).features.includes(feature);
}

export function getPlanLimit(user: Who, resource: Resource): number | null {
  return ent(user).limits[resource];
}

/** Darf noch ein Stück angelegt werden? usage = aktueller Bestand. */
export function canCreateResource(user: Who, resource: Resource, usage: number): boolean {
  const limit = getPlanLimit(user, resource);
  return limit === null || usage < limit;
}

export interface LimitState {
  resource: Resource;
  usage: number;
  limit: number | null;
  /** Noch frei; null bei unbegrenzt. */
  left: number | null;
  /** Mehr Bestand als erlaubt, etwa nach einem Downgrade. Daten bleiben. */
  over: boolean;
  canCreate: boolean;
  /** Kleinster Tarif, der mehr erlaubt; null wenn keiner. */
  upgrade: PlanId | null;
}

export function limitState(user: Who, resource: Resource, usage: number): LimitState {
  const e = ent(user);
  const limit = e.limits[resource];
  const upgrade = PLAN_ORDER.find((p) => {
    if (!PLANS[p].sellable || PLANS[p].rank <= PLANS[e.plan].rank) return false;
    const l = planLimits(p)[resource];
    return l === null || (limit !== null && l > limit);
  }) ?? null;
  return {
    resource, usage, limit,
    left: limit === null ? null : Math.max(0, limit - usage),
    over: limit !== null && usage > limit,
    canCreate: limit === null || usage < limit,
    upgrade,
  };
}

/** Kleinster buchbarer Tarif mit dieser Funktion; null, wenn keiner. */
export function getUpgradePlan(feature: Feature): PlanId | null {
  return PLAN_ORDER.find((p) => PLANS[p].sellable && planFeatures(p).has(feature)) ?? null;
}

/** Welche Funktionen ein Wechsel von a nach b hinzufügt oder wegnimmt. */
export function planDiff(from: PlanId, to: PlanId): { gained: Feature[]; lost: Feature[] } {
  const a = planFeatures(from);
  const b = planFeatures(to);
  return { gained: [...b].filter((f) => !a.has(f)), lost: [...a].filter((f) => !b.has(f)) };
}

export const featureName = (f: Feature) => FEATURES[f].name;
export { higher as higherPlan };
