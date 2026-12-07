"use client";

/**
 * Verwaltung: Aufrufe an /api/admin/* im Worker. Der Browser zeigt nur an.
 * Ob jemand Admin ist, prüft der Worker bei jeder Anfrage selbst (Tabelle
 * admins), und jede Änderung schreibt er ins Protokoll (admin_audit_log).
 * Ein manipulierter Browser kann hier also nichts freischalten.
 */
import type { Feature, PlanId } from "../plans/config";
import type { SubscriptionStatus } from "../plans/entitlements";
import { api } from "./api";

export interface AdminMetrics {
  /** Cent pro Monat, aus aktiven und zahlenden Abos (Jahresabos / 12). */
  mrr: number;
  arr: number;
  payingCustomers: number;
  trialing: number;
  pastDue: number;
  byPlan: Partial<Record<PlanId, number>>;
  /** Kündigungen der letzten 30 Tage geteilt durch zahlende Abos am Anfang; null ohne Grundlage. */
  churn30: number | null;
  canceled30: number;
  startOfPeriod: number;
  accounts: number;
  newAccounts30: number;
}

export interface AdminGrant {
  id: string;
  plan: PlanId | null;
  features: Feature[];
  until: string | null;
  reason: string;
  createdAt: string;
  createdBy: string;
}

export interface AdminUser {
  id: string;
  email: string;
  createdAt: string;
  plan: PlanId;
  status: SubscriptionStatus;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  grants: AdminGrant[];
  overrides: Partial<Record<Feature, boolean>>;
}

export interface AdminCoupon {
  id: string;
  code: string;
  percentOff: number | null;
  /** Cent */
  amountOff: number | null;
  duration: "once" | "repeating" | "forever";
  months: number | null;
  redemptions: number;
  maxRedemptions: number | null;
  expiresAt: string | null;
  active: boolean;
}

export interface FeatureFlag {
  feature: Feature;
  enabled: boolean;
  note: string | null;
  updatedAt: string;
}

export interface AppSettings {
  maintenance: boolean;
  message: string | null;
  /** Offene Beta: alle angemeldeten Konten erhalten PREMIUM, bis es ausgeschaltet wird. */
  betaAll: boolean;
}

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown>;
}

export const adminMetrics = () => api<AdminMetrics>("/admin/metrics");
export const adminUsers = (q: string) => api<{ users: AdminUser[] }>(`/admin/users?q=${encodeURIComponent(q)}`);

export const addGrant = (g: { userId: string; plan: PlanId | null; features: Feature[]; until: string | null; reason: string }) =>
  api<{ grant: AdminGrant }>("/admin/grants", { method: "POST", body: JSON.stringify(g) });
export const removeGrant = (id: string, reason: string) =>
  api<{ ok: true }>(`/admin/grants/${encodeURIComponent(id)}`, { method: "DELETE", body: JSON.stringify({ reason }) });

/** value null entfernt die Ausnahme wieder. */
export const setOverride = (o: { userId: string; feature: Feature; value: boolean | null; reason: string }) =>
  api<{ ok: true }>("/admin/overrides", { method: "PUT", body: JSON.stringify(o) });

export const adminCoupons = () => api<{ coupons: AdminCoupon[] }>("/admin/coupons");
export const createCoupon = (c: {
  code: string; percentOff: number | null; amountOff: number | null; duration: AdminCoupon["duration"];
  months: number | null; maxRedemptions: number | null; expiresAt: string | null;
}) => api<{ coupon: AdminCoupon }>("/admin/coupons", { method: "POST", body: JSON.stringify(c) });
export const deactivateCoupon = (id: string) => api<{ ok: true }>(`/admin/coupons/${encodeURIComponent(id)}`, { method: "DELETE" });

export const adminFlags = () => api<{ flags: FeatureFlag[] }>("/admin/flags");
export const setFlag = (f: { feature: Feature; enabled: boolean; note: string | null }) =>
  api<{ flag: FeatureFlag }>("/admin/flags", { method: "PUT", body: JSON.stringify(f) });

export const adminSettings = () => api<AppSettings>("/admin/settings");
export const saveSettings = (s: AppSettings) => api<AppSettings>("/admin/settings", { method: "PUT", body: JSON.stringify(s) });

export const adminAudit = () => api<{ entries: AuditEntry[] }>("/admin/audit?limit=200");
