/**
 * Stripe ohne Bibliothek: REST mit Formular-Kodierung, Webhook-Signatur mit
 * WebCrypto. Der geheime Schlüssel bleibt im Worker.
 */
import type { PlanId } from "../src/lib/plans/config";
import type { SubscriptionStatus } from "../src/lib/plans/entitlements";
import type { SubRow } from "./repo";

export type ParamValue = string | number | boolean | null | undefined | Params | Params[] | string[];
export interface Params {
  [key: string]: ParamValue;
}

export interface Stripe {
  get<T>(path: string, params?: Params): Promise<T>;
  /** idempotencyKey: dieselbe Anfrage zweimal erzeugt nur ein Objekt (24 Stunden lang). */
  post<T>(path: string, params?: Params, opts?: { idempotencyKey?: string }): Promise<T>;
  del<T>(path: string): Promise<T>;
}

export class StripeError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

/** Verschachtelte Werte wie Stripe sie erwartet: line_items[0][price]=… */
export function form(params: Params, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === "object") out.push(...form(item as Params, `${key}[${i}]`));
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof v === "object") out.push(...form(v, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export function stripeClient(secret: string, fetcher: typeof fetch = fetch): Stripe {
  const call = async <T>(method: string, path: string, params?: Params, idempotencyKey?: string): Promise<T> => {
    const qs = params ? form(params).join("&") : "";
    const url = `https://api.stripe.com/v1${path}${method === "GET" && qs ? `?${qs}` : ""}`;
    const res = await fetcher(url, {
      method,
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/x-www-form-urlencoded",
        // Feste API-Fassung: Antworten ändern sich nicht unbemerkt.
        "Stripe-Version": "2025-03-31.basil",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: method === "GET" || method === "DELETE" ? undefined : qs,
    });
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } } & T;
    if (!res.ok) throw new StripeError(body.error?.message ?? "Stripe antwortet nicht wie erwartet.", res.status, body.error?.code);
    return body;
  };
  return {
    get: (p, q) => call("GET", p, q),
    post: (p, q, o) => call("POST", p, q, o?.idempotencyKey),
    del: (p) => call("DELETE", p),
  };
}

// ---------- Webhook ----------

const enc = new TextEncoder();

function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Vergleich in konstanter Zeit, damit die Signatur nicht erraten werden kann. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function signPayload(secret: string, timestamp: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${body}`)));
}

/**
 * Prüft den Stripe-Signature-Kopf (t=…,v1=…). Nur frische Nachrichten
 * (5 Minuten), damit abgefangene Anfragen nicht wiederholt werden können.
 */
export async function verifyWebhook(header: string | null, body: string, secret: string, nowSec = Date.now() / 1000, tolerance = 300): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSec - t) > tolerance) return false;
  const want = await signPayload(secret, t, body);
  return sigs.some((s) => same(s, want));
}

// ---------- Abo aus Stripe in unsere Zeile übersetzen ----------

export interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end?: number;
  trial_end: number | null;
  start_date: number;
  canceled_at: number | null;
  metadata?: Record<string, string>;
  items: { data: { current_period_end?: number; price: { id: string; recurring?: { interval?: string } | null } }[] };
}

/** price_… → Tarif und Intervall, aus STRIPE_PRICES. */
export function parsePrices(raw: string | undefined): Map<string, { plan: PlanId; interval: "month" | "year" }> {
  const out = new Map<string, { plan: PlanId; interval: "month" | "year" }>();
  if (!raw) return out;
  try {
    for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, string>)) {
      const [plan, interval] = k.split("_");
      if ((interval === "month" || interval === "year") && typeof v === "string") out.set(v, { plan: plan as PlanId, interval });
    }
  } catch {
    /* falsch konfiguriert: leer, Checkout antwortet mit 503 */
  }
  return out;
}

const STATUS: Record<string, SubscriptionStatus> = {
  active: "active", trialing: "trialing", past_due: "past_due", canceled: "canceled", unpaid: "unpaid",
  incomplete: "incomplete", incomplete_expired: "canceled", paused: "unpaid",
};

const iso = (sec: number | null | undefined) => (sec ? new Date(sec * 1000).toISOString() : null);

export function subscriptionPatch(sub: StripeSubscription, prices: ReturnType<typeof parsePrices>): Partial<SubRow> | null {
  const item = sub.items.data[0];
  const known = item ? prices.get(item.price.id) : undefined;
  if (!known) return null;
  return {
    plan: known.plan,
    status: STATUS[sub.status] ?? "incomplete",
    stripe_customer_id: sub.customer,
    stripe_subscription_id: sub.id,
    stripe_price_id: item.price.id,
    // Seit API 2025-03-31 steht das Periodenende am Posten, vorher am Abo.
    current_period_end: iso(item.current_period_end ?? sub.current_period_end),
    cancel_at_period_end: sub.cancel_at_period_end,
    billing_interval: known.interval,
    trial_end: iso(sub.trial_end),
    started_at: iso(sub.start_date),
    canceled_at: iso(sub.canceled_at),
  };
}
