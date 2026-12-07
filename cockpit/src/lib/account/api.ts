"use client";

/**
 * Server-Schnittstelle (Cloudflare Worker, worker/index.ts). Jede Anfrage
 * trägt den Supabase-Zugangstoken; der Worker prüft ihn selbst und
 * entscheidet serverseitig. Der Browser bekommt nur Ergebnisse, nie Schlüssel.
 */
import { storeAccessToken } from "../plans/client";
import type { PlanId } from "../plans/config";
import { ACCOUNTS_ENABLED, API_BASE } from "./config";
import { accessToken, session } from "./session";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!ACCOUNTS_ENABLED) throw new ApiError("Konten sind in dieser Fassung noch nicht freigeschaltet.", 503);
  const token = await accessToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Der Server ist gerade nicht erreichbar.", 0);
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(body.error ?? "Das hat nicht geklappt.", res.status);
  return body;
}

export interface Me {
  id: string;
  email: string;
  admin: boolean;
  plan: PlanId;
  status: string;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  interval: "month" | "year" | null;
  trialEnd: string | null;
}

/** Holt Konto, Abo und den signierten Freischaltungs-Token. */
export async function refreshMe(): Promise<Me> {
  const r = await api<{ me: Me; token: string }>("/me");
  await storeAccessToken(r.token);
  session.set((s) => (s ? { ...s, admin: r.me.admin } : s));
  return r.me;
}

export const checkout = (plan: PlanId, interval: "month" | "year", coupon?: string) =>
  api<{ url: string }>("/billing/checkout", { method: "POST", body: JSON.stringify({ plan, interval, coupon: coupon || undefined }) });

export const portal = () => api<{ url: string }>("/billing/portal", { method: "POST" });

export interface Invoice {
  id: string;
  number: string | null;
  date: string;
  total: number;
  currency: string;
  status: string;
  pdf: string | null;
}
export const invoices = () => api<{ invoices: Invoice[] }>("/billing/invoices");

export const deleteAccount = (confirm: string) => api<{ ok: true }>("/account", { method: "DELETE", body: JSON.stringify({ confirm }) });
export const serverExport = () => api<Record<string, unknown>>("/account/export");

export interface Status {
  maintenance: boolean;
  message: string | null;
}
/** Öffentlich, ohne Anmeldung. */
export async function status(): Promise<Status | null> {
  try {
    const r = await fetch(`${API_BASE}/api/status`);
    return r.ok ? ((await r.json()) as Status) : null;
  } catch {
    return null;
  }
}
