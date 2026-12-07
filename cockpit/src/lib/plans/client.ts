"use client";

/**
 * Woher der Browser seine Freischaltungen bekommt.
 *
 * - "beta" (Stand jetzt): Es gibt noch keine Konten und keine Zahlungen.
 *   Alle Funktionen sind frei und das steht sichtbar so da. Nichts wird
 *   vorgetäuscht.
 * - "server": Der Server schickt einen signierten Token (token.ts). Ohne
 *   gültigen Token gilt FREE.
 * - Testmodus: nur in Entwicklung, Vorschau und Testbuild
 *   (NEXT_PUBLIC_DEV_TOOLS=1). Im veröffentlichten Build ist dieser Zweig
 *   nicht enthalten; scripts/check-build.mjs prüft das bei jedem Build.
 */
import { useSyncExternalStore } from "react";
import { createSetting } from "../store/setting";
import { PLANS, type PlanId } from "./config";
import { getEntitlements, type Entitlements, type SubscriptionStatus } from "./entitlements";
import { fromB64url, verifyToken } from "./token";

export type PlanSource = "beta" | "server";
export const PLAN_SOURCE: PlanSource = process.env.NEXT_PUBLIC_PLAN_SOURCE === "server" ? "server" : "beta";

/** Testwerkzeuge: in "next dev" immer, im Build nur mit NEXT_PUBLIC_DEV_TOOLS=1. */
export const DEV_TOOLS = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEV_TOOLS === "1";

export interface Access {
  ent: Entitlements;
  source: "beta" | "server" | "test" | "none";
  /** Ein Satz zur Herkunft, für Tarifseite und Hinweise. */
  note: string;
}

export interface TestPlan {
  plan: PlanId;
  status: SubscriptionStatus;
}

const isPlan = (v: unknown): v is PlanId => typeof v === "string" && v in PLANS;
const STATUSES: SubscriptionStatus[] = ["none", "active", "trialing", "past_due", "canceled", "incomplete", "unpaid"];

/** Simulierter Tarif im Testmodus. Im veröffentlichten Build null. */
export const testPlan = DEV_TOOLS
  ? createSetting<TestPlan | null>("cockpit-devplan", (raw) => {
    const o = raw as Partial<TestPlan> | null;
    if (!o || !isPlan(o.plan)) return null;
    return { plan: o.plan, status: STATUSES.includes(o.status as SubscriptionStatus) ? (o.status as SubscriptionStatus) : "active" };
  }, null)
  : null;

const BETA: Access = {
  ent: { ...getEntitlements({ plan: "premium", status: "active" }), via: "grant" },
  source: "beta",
  note: "Vorabversion: Bis die Tarife starten, sind alle Funktionen frei. Es wird nichts abgebucht.",
};

const FREE: Access = {
  ent: getEntitlements({ plan: "free", status: "none" }),
  source: "none",
  note: "Ohne Anmeldung gilt der Tarif FREE.",
};

// ---------- Server-Token ----------

export const ACCESS_KEY = "cockpit-access";
const PUBLIC_KEY = process.env.NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY ?? "";

let serverAccess: Access | null = null;
let verifying = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function loadServerAccess() {
  if (verifying) return;
  verifying = true;
  try {
    const token = localStorage.getItem(ACCESS_KEY);
    const jwk = PUBLIC_KEY ? (JSON.parse(PUBLIC_KEY) as JsonWebKey) : null;
    const p = token && jwk ? await verifyToken(token, jwk) : null;
    serverAccess = p
      ? { ent: p.ent, source: "server", note: `Dein Tarif laut Konto, bestätigt bis ${new Date(p.exp * 1000).toLocaleDateString("de-DE")}.` }
      : FREE;
  } catch {
    serverAccess = FREE;
  } finally {
    verifying = false;
    emit();
  }
}

/**
 * Sollte der Browser einen frischen Token holen? Ja, wenn keiner da ist oder
 * der gespeicherte älter als zwölf Stunden ist (gültig sind sie drei Tage).
 * Nur zur Planung, nicht zur Prüfung: Die Signatur prüft loadServerAccess.
 */
export function accessTokenStale(nowSec = Date.now() / 1000): boolean {
  try {
    const token = localStorage.getItem(ACCESS_KEY);
    if (!token) return true;
    const p = JSON.parse(new TextDecoder().decode(fromB64url(token.split(".")[1] ?? ""))) as { iat?: number };
    return typeof p.iat !== "number" || nowSec - p.iat > 12 * 3600;
  } catch {
    return true;
  }
}

/** Neuen Token vom Server übernehmen (nach Anmeldung, Kauf oder Abgleich). */
export async function storeAccessToken(token: string | null) {
  try {
    if (token) localStorage.setItem(ACCESS_KEY, token);
    else localStorage.removeItem(ACCESS_KEY);
  } catch {
    /* Ohne Speicher gilt der Token nur für diese Sitzung. */
  }
  serverAccess = null;
  await loadServerAccess();
}

// ---------- Zusammenführen ----------

let cached: { key: string; access: Access } | null = null;

function compute(): Access | null {
  const t = testPlan?.get() ?? null;
  if (t) {
    const key = `test:${t.plan}:${t.status}`;
    if (cached?.key !== key) {
      cached = {
        key,
        access: {
          ent: getEntitlements({ plan: t.plan, status: t.status, periodEnd: new Date(Date.now() + 86_400_000).toISOString() }),
          source: "test",
          note: `Testmodus: Tarif ${PLANS[t.plan].name} wird nur simuliert. Nichts davon ist bezahlt oder gespeichert.`,
        },
      };
    }
    return cached.access;
  }
  if (PLAN_SOURCE === "beta") return BETA;
  if (!serverAccess) {
    if (typeof window !== "undefined") void loadServerAccess();
    return null;
  }
  return serverAccess;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const off = testPlan?.subscribe(cb);
  return () => {
    listeners.delete(cb);
    off?.();
  };
}

/**
 * Aktuelle Freischaltungen. null, solange der Server-Token noch geprüft wird
 * (Millisekunden); gesperrte Bereiche zeigen dann nichts statt kurz ein Schloss.
 */
export function useAccess(): Access | null {
  return useSyncExternalStore(subscribe, compute, () => null);
}

export function getAccess(): Access | null {
  return compute();
}
