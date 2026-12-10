/**
 * Server-Schnittstelle unter /api. Reine Logik: Daten kommen über Repo,
 * Zahlungen über Stripe; beides wird hereingereicht, damit die Tests mit
 * Attrappen laufen (worker/api.test.ts).
 *
 * Regeln:
 * - Wer jemand ist, sagt nur der geprüfte Supabase-Zugangstoken.
 * - Was jemand darf, rechnet getEntitlements aus denselben Tarifdaten wie im
 *   Browser (src/lib/plans/). Der Browser bekommt das Ergebnis signiert.
 * - Admin-Aktionen: erst ins Protokoll, dann ausführen. Ist das Protokoll
 *   nicht erreichbar, passiert nichts.
 * - Stripe-Ereignisse: Signatur prüfen, jedes Ereignis genau einmal, Abo-Stand
 *   immer frisch bei Stripe holen (Reihenfolge der Ereignisse egal).
 */
import { FEATURES, PLANS, type Feature, type PlanId } from "../src/lib/plans/config";
import { getEntitlements, type Entitlements, type Grant } from "../src/lib/plans/entitlements";
import { signToken } from "../src/lib/plans/token";
import type { Env } from "./env";
import type { AuditInput, AuthUser, FlagRow, GrantRow, OverrideRow, Repo, SettingsRow, SubRow } from "./repo";
import { parsePrices, StripeError, subscriptionPatch, verifyWebhook, type Params, type Stripe, type StripeSubscription } from "./stripe";

export interface Deps {
  env: Env;
  repo: Repo | null;
  stripe: Stripe | null;
  now?: () => number;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const DAY = 86_400_000;
/** So lange gilt ein Freischaltungs-Token; der Browser holt vorher einen neuen. */
export const TOKEN_TTL_SEC = 3 * 86_400;
/** Abos, neben denen kein zweites gekauft werden darf. */
const LIVE = new Set(["active", "trialing", "past_due", "unpaid", "incomplete"]);

const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });

interface Ctx {
  req: Request;
  url: URL;
  deps: Deps;
  now: number;
  params: Record<string, string>;
}

// ---------- Hilfen ----------

function need<T>(v: T | null | undefined, message: string): T {
  if (v === null || v === undefined || v === "") throw new HttpError(503, message);
  return v;
}
const repoOf = (c: Ctx) => need(c.deps.repo, "Konten sind auf dem Server noch nicht eingerichtet.");
const stripeOf = (c: Ctx) => need(c.deps.stripe, "Zahlungen sind auf dem Server noch nicht eingerichtet.");
const bad = (message: string): never => {
  throw new HttpError(400, message);
};

const isPlan = (v: unknown): v is PlanId => typeof v === "string" && Object.hasOwn(PLANS, v);
const isFeature = (v: unknown): v is Feature => typeof v === "string" && Object.hasOwn(FEATURES, v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown, what = "Konto"): string => (typeof v === "string" && UUID.test(v) ? v : bad(`Ungültige Kennung (${what}).`));
const iso = (sec: number | null | undefined) => (sec ? new Date(sec * 1000).toISOString() : null);

function text(v: unknown, max: number, message: string, min = 0): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min || s.length > max) bad(message);
  return s;
}

function int(v: unknown, min: number, max: number, message: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) bad(message);
  return n;
}

function futureIso(v: unknown, now: number, message: string): string {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  if (!Number.isFinite(t) || t <= now) bad(message);
  return new Date(t).toISOString();
}

async function body<T>(c: Ctx): Promise<Partial<T>> {
  if (Number(c.req.headers.get("Content-Length") ?? 0) > 65_536) throw new HttpError(413, "Die Anfrage ist zu groß.");
  const raw = await c.req.text();
  if (raw.length > 65_536) throw new HttpError(413, "Die Anfrage ist zu groß.");
  if (!raw.trim()) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Partial<T>;
  } catch {
    /* unten */
  }
  return bad("Die Anfrage ist kein gültiges JSON.");
}

async function signedIn(c: Ctx): Promise<AuthUser> {
  const repo = repoOf(c);
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(c.req.headers.get("Authorization") ?? "");
  if (!m) throw new HttpError(401, "Bitte melde dich an.");
  const u = await repo.userFromToken(m[1]);
  if (!u) throw new HttpError(401, "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.");
  return u;
}

async function adminUser(c: Ctx): Promise<AuthUser> {
  const u = await signedIn(c);
  if (!(await repoOf(c).isAdmin(u.id))) throw new HttpError(403, "Kein Zugriff: Dieser Bereich ist der Verwaltung vorbehalten.");
  return u;
}

/**
 * Erst protokollieren, dann handeln. Scheitert das Protokoll, unterbleibt die
 * Aktion. Scheitert die Aktion, steht auch das im Protokoll.
 */
async function audited<T>(repo: Repo, entry: AuditInput, action: () => Promise<T>): Promise<T> {
  try {
    await repo.audit(entry);
  } catch (e) {
    console.error("Protokoll nicht erreichbar", e);
    throw new HttpError(503, "Das Protokoll ist gerade nicht erreichbar. Aus Sicherheitsgründen wurde nichts geändert.");
  }
  try {
    return await action();
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 200) : "unbekannt";
    await repo.audit({ ...entry, action: `${entry.action}.failed`, detail: { ...entry.detail, error } }).catch(() => undefined);
    throw e;
  }
}

const appUrl = (c: Ctx) => (c.deps.env.APP_URL || c.url.origin).replace(/\/$/, "");

// ---------- Freischaltungen ----------

/** Was eine Person darf: Abo, Freischaltungen, Ausnahmen, globale Schalter, offene Beta. */
export function entitlementsFor(
  sub: SubRow | null, grants: GrantRow[], overrides: OverrideRow[], flags: FlagRow[], settings: SettingsRow, now: number,
): Entitlements {
  const g: Grant[] = grants
    .filter((x) => x.plan === null || isPlan(x.plan))
    .map((x) => ({ plan: x.plan ?? undefined, features: x.features.filter(isFeature), until: x.until, reason: x.reason }));
  if (settings.beta_all) g.push({ plan: "premium", reason: "Offene Beta" });
  return getEntitlements({
    plan: sub && isPlan(sub.plan) ? sub.plan : "free",
    status: sub?.status ?? "none",
    periodEnd: sub?.current_period_end ?? null,
    grants: g,
    overrides: Object.fromEntries(overrides.filter((o) => isFeature(o.feature)).map((o) => [o.feature, o.enabled])),
    flags: Object.fromEntries(flags.filter((f) => isFeature(f.feature)).map((f) => [f.feature, f.enabled])),
  }, now);
}

// ---------- Öffentlich ----------

async function status(c: Ctx) {
  if (!c.deps.repo) return json({ maintenance: false, message: null });
  const s = await c.deps.repo.settings();
  return json({ maintenance: s.maintenance, message: s.message });
}

// ---------- Konto ----------

async function me(c: Ctx) {
  const u = await signedIn(c);
  const repo = repoOf(c);
  const rawKey = need(c.deps.env.ENTITLEMENTS_PRIVATE_JWK, "Freischaltungen sind auf dem Server noch nicht eingerichtet.");
  let key: JsonWebKey;
  try {
    key = JSON.parse(rawKey) as JsonWebKey;
  } catch {
    throw new HttpError(503, "Der Signaturschlüssel auf dem Server ist ungültig.");
  }
  const [sub, grants, overrides, flags, settings, admin] = await Promise.all([
    repo.subscription(u.id), repo.grants([u.id]), repo.overrides([u.id]), repo.flags(), repo.settings(), repo.isAdmin(u.id),
  ]);
  const ent = entitlementsFor(sub, grants, overrides, flags, settings, c.now);
  const iat = Math.floor(c.now / 1000);
  const token = await signToken({ sub: u.id, iat, exp: iat + TOKEN_TTL_SEC, ent }, key);
  const hasSub = Boolean(sub?.stripe_subscription_id);
  return json({
    me: {
      id: u.id,
      email: u.email,
      admin,
      plan: ent.plan,
      status: hasSub && sub ? sub.status : "none",
      periodEnd: hasSub ? sub?.current_period_end ?? null : null,
      cancelAtPeriodEnd: hasSub ? Boolean(sub?.cancel_at_period_end) : false,
      interval: hasSub ? sub?.billing_interval ?? null : null,
      trialEnd: hasSub && sub?.status === "trialing" ? sub.trial_end : null,
    },
    token,
  });
}

async function deleteAccount(c: Ctx) {
  const u = await signedIn(c);
  const b = await body<{ confirm: string }>(c);
  if (b.confirm !== "LÖSCHEN") bad("Zur Bestätigung bitte LÖSCHEN eingeben.");
  const repo = repoOf(c);
  const sub = await repo.subscription(u.id);
  if (sub?.stripe_customer_id) {
    // Erst die Zahlung beenden, dann das Konto: Nie ein Abo ohne Konto zurücklassen.
    const stripe = stripeOf(c);
    const gone = (e: unknown) => {
      if (!(e instanceof StripeError && e.status === 404)) throw e;
    };
    if (sub.stripe_subscription_id && sub.status !== "canceled") {
      await stripe.del(`/subscriptions/${sub.stripe_subscription_id}`).catch(gone);
    }
    await stripe.del(`/customers/${sub.stripe_customer_id}`).catch(gone);
  }
  await repo.deleteUser(u.id);
  return json({ ok: true });
}

async function exportAccount(c: Ctx) {
  const u = await signedIn(c);
  const data = await repoOf(c).exportUser(u.id);
  return json({
    exportiert: new Date(c.now).toISOString(),
    hinweis: "Kontakte, Notizen und Rückblicke liegen auf dem Server nur verschlüsselt. Lesbar exportierst du sie im Cockpit unter Daten.",
    ...data,
  });
}

// ---------- Zahlungen ----------

async function checkout(c: Ctx) {
  const u = await signedIn(c);
  const repo = repoOf(c);
  const stripe = stripeOf(c);
  const settings = await repo.settings();
  if (settings.maintenance) throw new HttpError(503, settings.message || "Wartungsarbeiten: Käufe sind kurz pausiert. Bitte versuch es später noch einmal.");
  const b = await body<{ plan: string; interval: string; coupon: string }>(c);
  const plan = b.plan;
  if (!isPlan(plan) || plan === "free" || !PLANS[plan].sellable) bad("Diesen Tarif gibt es nicht zu kaufen.");
  const interval = b.interval === "month" || b.interval === "year" ? b.interval : bad("Bitte monatlich oder jährlich wählen.");
  const price = [...parsePrices(c.deps.env.STRIPE_PRICES)].find(([, v]) => v.plan === plan && v.interval === interval)?.[0];
  if (!price) throw new HttpError(503, "Für diesen Tarif ist auf dem Server noch kein Preis hinterlegt.");
  if (!u.confirmed) throw new HttpError(403, "Bitte bestätige zuerst deine E-Mail-Adresse. Der Link steht in der Willkommensmail.");

  const sub = await repo.subscription(u.id);
  if (sub?.stripe_subscription_id && LIVE.has(sub.status)) {
    throw new HttpError(409, "Du hast schon ein Abo. Tarif wechseln oder kündigen geht über „Abo, Zahlung und Kündigung“.");
  }

  // Gutschein vor dem Anlegen prüfen, damit ein Tippfehler sofort auffällt.
  const code = typeof b.coupon === "string" ? b.coupon.trim() : "";
  let discounts: Params[] | null = null;
  if (code) {
    const unknown = "Diesen Gutscheincode gibt es nicht oder er ist abgelaufen.";
    if (!/^[A-Za-z0-9-]{3,32}$/.test(code)) bad(unknown);
    const found = await stripe.get<{ data: { id: string }[] }>("/promotion_codes", { code, active: true, limit: 1 });
    if (!found.data.length) bad(unknown);
    discounts = [{ promotion_code: found.data[0].id }];
  }

  let customer = sub?.stripe_customer_id ?? null;
  if (!customer) {
    // Derselbe Schlüssel zweimal ergibt bei Stripe nur einen Kunden.
    const created = await stripe.post<{ id: string }>("/customers", { email: u.email, metadata: { user_id: u.id } }, { idempotencyKey: `customer-${u.id}` });
    customer = created.id;
    await repo.saveSubscription(u.id, { stripe_customer_id: customer });
  }

  const trialDays = Math.max(0, Math.min(90, Math.floor(Number(c.deps.env.TRIAL_DAYS) || 0)));
  const firstTime = !sub?.started_at && !sub?.stripe_subscription_id;
  const tax = c.deps.env.STRIPE_AUTOMATIC_TAX === "1";
  const consent = c.deps.env.STRIPE_CONSENT_TEXT?.trim().slice(0, 1200) || null;
  const base = appUrl(c);
  const params: Params = {
    mode: "subscription",
    customer,
    client_reference_id: u.id,
    line_items: [{ price, quantity: 1 }],
    success_url: `${base}/cockpit/tarif?checkout=ok`,
    cancel_url: `${base}/cockpit/tarif?checkout=abbruch`,
    locale: "de",
    subscription_data: {
      metadata: { user_id: u.id, plan },
      ...(trialDays > 0 && firstTime ? { trial_period_days: trialDays } : {}),
    },
    ...(discounts ? { discounts } : { allow_promotion_codes: true }),
    ...(tax ? { automatic_tax: { enabled: true }, customer_update: { address: "auto", name: "auto" }, tax_id_collection: { enabled: true } } : {}),
    ...(consent ? { consent_collection: { terms_of_service: "required" }, custom_text: { terms_of_service_acceptance: { message: consent } } } : {}),
  };
  const session = await stripe.post<{ url: string }>("/checkout/sessions", params);
  return json({ url: session.url });
}

async function portal(c: Ctx) {
  // Bewusst auch während Wartung: Kündigen muss immer gehen.
  const u = await signedIn(c);
  const sub = await repoOf(c).subscription(u.id);
  if (!sub?.stripe_customer_id) throw new HttpError(404, "Es gibt noch kein Abo zu verwalten.");
  const s = await stripeOf(c).post<{ url: string }>("/billing_portal/sessions", {
    customer: sub.stripe_customer_id, return_url: `${appUrl(c)}/cockpit/tarif`, locale: "de",
  });
  return json({ url: s.url });
}

interface StripeInvoice {
  id: string;
  number: string | null;
  created: number;
  total: number;
  currency: string;
  status: string | null;
  invoice_pdf?: string | null;
}

async function invoices(c: Ctx) {
  const u = await signedIn(c);
  const sub = await repoOf(c).subscription(u.id);
  if (!sub?.stripe_customer_id || !c.deps.stripe) return json({ invoices: [] });
  const r = await c.deps.stripe.get<{ data: StripeInvoice[] }>("/invoices", { customer: sub.stripe_customer_id, limit: 24 });
  return json({
    invoices: r.data.filter((i) => i.status && i.status !== "draft").map((i) => ({
      id: i.id, number: i.number, date: iso(i.created), total: i.total, currency: i.currency, status: i.status, pdf: i.invoice_pdf ?? null,
    })),
  });
}

// ---------- Stripe-Webhook ----------

type SyncResult = "saved" | "unknown-price" | "no-user" | "conflict" | "stale";

/** Überträgt den aktuellen Stand eines Stripe-Abos in die Datenbank. */
export async function syncSubscription(sub: StripeSubscription, repo: Repo, prices: ReturnType<typeof parsePrices>, userHint: string | null): Promise<SyncResult> {
  const patch = subscriptionPatch(sub, prices);
  if (!patch) {
    console.warn("Abo mit unbekanntem Preis, nicht übernommen", sub.id);
    return "unknown-price";
  }
  const byCustomer = await repo.subscriptionByCustomer(sub.customer);
  const fromMeta = sub.metadata?.user_id && UUID.test(sub.metadata.user_id) ? sub.metadata.user_id : null;
  const userId = fromMeta ?? byCustomer?.user_id ?? (userHint && UUID.test(userHint) ? userHint : null);
  if (!userId) {
    console.warn("Kein Konto zu diesem Stripe-Kunden", sub.customer);
    return "no-user";
  }
  if (byCustomer && byCustomer.user_id !== userId) {
    console.error("Stripe-Kunde gehört zu einem anderen Konto, nichts geändert", sub.customer);
    return "conflict";
  }
  const current = byCustomer ?? (await repo.subscription(userId));
  // Ein spätes Ereignis zu einem alten, beendeten Abo überschreibt kein neueres laufendes.
  if (current?.stripe_subscription_id && current.stripe_subscription_id !== sub.id && LIVE.has(current.status) && !LIVE.has(patch.status ?? "")) {
    return "stale";
  }
  if (current?.stripe_subscription_id && current.stripe_subscription_id !== sub.id && LIVE.has(current.status)) {
    console.warn("Zweites laufendes Abo für dasselbe Konto; das neuere gilt. Bitte in Stripe prüfen.", userId);
  }
  await repo.saveSubscription(userId, patch);
  return "saved";
}

interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** Welches Abo ein Ereignis betrifft (und welches Konto, falls bekannt). */
export function subscriptionOfEvent(e: StripeEvent): { subId: string | null; userHint: string | null } {
  const o = e.data.object;
  switch (e.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      return o.mode === "subscription" ? { subId: str(o.subscription), userHint: str(o.client_reference_id) } : { subId: null, userHint: null };
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
    case "customer.subscription.trial_will_end":
      return { subId: str(o.id), userHint: null };
    case "invoice.paid":
    case "invoice.payment_succeeded":
    case "invoice.payment_failed":
    case "invoice.payment_action_required":
    case "invoice.marked_uncollectible": {
      // Ab API 2025-03-31 steht das Abo unter parent.subscription_details.
      const parent = o.parent as { subscription_details?: { subscription?: unknown } } | null | undefined;
      return { subId: str(o.subscription) ?? str(parent?.subscription_details?.subscription), userHint: null };
    }
    default:
      return { subId: null, userHint: null };
  }
}

async function webhook(c: Ctx) {
  const secret = need(c.deps.env.STRIPE_WEBHOOK_SECRET, "Der Webhook ist auf dem Server noch nicht eingerichtet.");
  const repo = repoOf(c);
  const stripe = stripeOf(c);
  const raw = await c.req.text();
  if (!(await verifyWebhook(c.req.headers.get("Stripe-Signature"), raw, secret, c.now / 1000))) {
    throw new HttpError(400, "Signatur ungültig.");
  }
  let event: StripeEvent;
  try {
    event = JSON.parse(raw) as StripeEvent;
  } catch {
    throw new HttpError(400, "Ungültiges Ereignis.");
  }
  if (typeof event.id !== "string" || !/^evt_[A-Za-z0-9]+$/.test(event.id) || typeof event.type !== "string" || !event.data?.object) {
    throw new HttpError(400, "Ungültiges Ereignis.");
  }
  if ((await repo.claimEvent(event.id, event.type)) === "done") return json({ received: true, duplicate: true });

  const { subId, userHint } = subscriptionOfEvent(event);
  let result: SyncResult | "ignored" = "ignored";
  if (subId && /^sub_[A-Za-z0-9]+$/.test(subId)) {
    // Immer den aktuellen Stand holen: So ist egal, in welcher Reihenfolge Ereignisse ankommen.
    const sub = await stripe.get<StripeSubscription>(`/subscriptions/${subId}`);
    result = await syncSubscription(sub, repo, parsePrices(c.deps.env.STRIPE_PRICES), userHint);
  }
  // Fehler oben führen zu 500: Stripe wiederholt, das Ereignis bleibt offen ("retry").
  await repo.finishEvent(event.id);
  return json({ received: true, result });
}

// ---------- Verwaltung ----------

export interface Metrics {
  mrr: number;
  arr: number;
  payingCustomers: number;
  trialing: number;
  pastDue: number;
  byPlan: Partial<Record<PlanId, number>>;
  churn30: number | null;
  canceled30: number;
  startOfPeriod: number;
  accounts: number;
  newAccounts30: number;
}

/**
 * Kennzahlen nach Listenpreis (ohne Rabatte und Steuern). Jahresabos zählen
 * mit einem Zwölftel. Kündigungsquote: Wer vor 30 Tagen zahlte und inzwischen
 * gekündigt ist, geteilt durch alle, die vor 30 Tagen zahlten.
 */
export function computeMetrics(subs: SubRow[], counts: { accounts: number; new30: number }, now: number): Metrics {
  const start = now - 30 * DAY;
  const t = (v: string | null) => (v ? Date.parse(v) : NaN);
  let mrr = 0;
  let paying = 0;
  let trialing = 0;
  let pastDue = 0;
  let canceled30 = 0;
  let startOfPeriod = 0;
  const byPlan: Partial<Record<PlanId, number>> = {};
  for (const s of subs) {
    if (!isPlan(s.plan) || s.plan === "free") continue;
    const price = PLANS[s.plan].price;
    const monthly = s.billing_interval === "year" ? Math.round(price.yearly / 12) : price.monthly;
    if (s.status === "active" || s.status === "past_due") {
      paying++;
      mrr += monthly;
      byPlan[s.plan] = (byPlan[s.plan] ?? 0) + 1;
    }
    if (s.status === "trialing") trialing++;
    if (s.status === "past_due") pastDue++;
    const started = t(s.started_at);
    const trialEnd = t(s.trial_end);
    const canceledAt = t(s.canceled_at);
    const payingAtStart = started <= start && !(trialEnd > start) && !(canceledAt <= start);
    if (payingAtStart) {
      startOfPeriod++;
      if (s.status === "canceled" && canceledAt > start && canceledAt <= now) canceled30++;
    }
  }
  return {
    mrr, arr: mrr * 12, payingCustomers: paying, trialing, pastDue, byPlan,
    churn30: startOfPeriod ? canceled30 / startOfPeriod : null, canceled30, startOfPeriod,
    accounts: counts.accounts, newAccounts30: counts.new30,
  };
}

async function adminMetrics(c: Ctx) {
  await adminUser(c);
  const repo = repoOf(c);
  const [subs, counts] = await Promise.all([repo.paidSubscriptions(), repo.accountCounts()]);
  return json(computeMetrics(subs, counts, c.now));
}

const grantOut = (g: GrantRow) => ({
  id: g.id, plan: g.plan, features: g.features, until: g.until, reason: g.reason, createdAt: g.created_at, createdBy: g.created_by ?? "",
});

async function adminUsers(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const q = (c.url.searchParams.get("q") ?? "").trim().slice(0, 120);
  // Zugriff auf Kontodaten protokollieren, ohne den Suchbegriff selbst zu speichern.
  await audited(repo, { actor: a.id, actor_email: a.email, action: "users.search", target: null, detail: { mitSuchbegriff: q.length > 0 } }, async () => undefined);
  const users = await repo.findUsers(q);
  const ids = users.map((u) => u.id);
  const [grants, overrides] = await Promise.all([repo.grants(ids), repo.overrides(ids)]);
  return json({
    users: users.map((u) => ({
      id: u.id, email: u.email, createdAt: u.created_at, plan: u.plan, status: u.status, periodEnd: u.period_end,
      cancelAtPeriodEnd: u.cancel_at_period_end,
      grants: grants.filter((g) => g.user_id === u.id).map(grantOut),
      overrides: Object.fromEntries(overrides.filter((o) => o.user_id === u.id).map((o) => [o.feature, o.enabled])),
    })),
  });
}

async function addGrant(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const b = await body<{ userId: string; plan: string | null; features: unknown[]; until: string | null; reason: string }>(c);
  const userId = uuid(b.userId);
  const plan = b.plan === null || b.plan === undefined || b.plan === "" ? null : isPlan(b.plan) ? b.plan : bad("Unbekannter Tarif.");
  const features = Array.isArray(b.features) ? b.features.map((f) => (isFeature(f) ? f : bad("Unbekannte Funktion."))) : [];
  if (!plan && !features.length) bad("Bitte einen Tarif oder mindestens eine Funktion wählen.");
  const until = b.until ? futureIso(b.until, c.now, "Das Ablaufdatum muss in der Zukunft liegen.") : null;
  const reason = text(b.reason, 140, "Bitte einen Grund angeben (höchstens 140 Zeichen).", 1);
  const grant = await audited(
    repo,
    { actor: a.id, actor_email: a.email, action: "grant.add", target: userId, detail: { plan, features, until, reason } },
    () => repo.addGrant({ user_id: userId, plan, features, until, reason, created_by: a.id }),
  );
  return json({ grant: grantOut(grant) });
}

async function removeGrant(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const id = uuid(c.params.id, "Freischaltung");
  const b = await body<{ reason: string }>(c);
  const reason = text(b.reason, 140, "Der Grund darf höchstens 140 Zeichen haben.") || "ohne Angabe";
  const removed = await audited(
    repo,
    { actor: a.id, actor_email: a.email, action: "grant.remove", target: id, detail: { reason } },
    () => repo.removeGrant(id),
  );
  if (!removed) throw new HttpError(404, "Diese Freischaltung gibt es nicht mehr.");
  return json({ ok: true });
}

async function setOverride(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const b = await body<{ userId: string; feature: string; value: boolean | null; reason: string }>(c);
  const userId = uuid(b.userId);
  const feature = isFeature(b.feature) ? b.feature : bad("Unbekannte Funktion.");
  const value = b.value === null || b.value === undefined ? null : typeof b.value === "boolean" ? b.value : bad("Wert: an, aus oder leer.");
  const reason = text(b.reason, 140, "Der Grund darf höchstens 140 Zeichen haben.") || "ohne Angabe";
  await audited(
    repo,
    { actor: a.id, actor_email: a.email, action: "override.set", target: userId, detail: { feature, value, reason } },
    () => repo.setOverride(userId, feature, value, a.id),
  );
  return json({ ok: true });
}

interface StripeCoupon {
  id: string;
  percent_off: number | null;
  amount_off: number | null;
  duration: "once" | "repeating" | "forever";
  duration_in_months: number | null;
}

interface StripePromo {
  id: string;
  code: string;
  active: boolean;
  times_redeemed: number;
  max_redemptions: number | null;
  expires_at: number | null;
  coupon?: StripeCoupon;
}

const promoOut = (p: StripePromo) => ({
  id: p.id,
  code: p.code,
  percentOff: p.coupon?.percent_off ?? null,
  amountOff: p.coupon?.amount_off ?? null,
  duration: p.coupon?.duration ?? "once",
  months: p.coupon?.duration_in_months ?? null,
  redemptions: p.times_redeemed,
  maxRedemptions: p.max_redemptions,
  expiresAt: iso(p.expires_at),
  active: p.active,
});

async function coupons(c: Ctx) {
  await adminUser(c);
  const r = await stripeOf(c).get<{ data: StripePromo[] }>("/promotion_codes", { limit: 100 });
  return json({ coupons: r.data.map(promoOut) });
}

async function createCoupon(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const stripe = stripeOf(c);
  const b = await body<{
    code: string; percentOff: number | null; amountOff: number | null; duration: string; months: number | null; maxRedemptions: number | null; expiresAt: string | null;
  }>(c);
  const code = typeof b.code === "string" ? b.code.trim().toUpperCase() : "";
  if (!/^[A-Z0-9-]{3,32}$/.test(code)) bad("Code: 3 bis 32 Zeichen, nur Buchstaben, Ziffern und Bindestrich.");
  const pct = b.percentOff ?? null;
  const amt = b.amountOff ?? null;
  if ((pct === null) === (amt === null)) bad("Bitte entweder einen Prozentsatz oder einen festen Betrag angeben.");
  if (pct !== null && !(typeof pct === "number" && pct > 0 && pct <= 100)) bad("Prozent: mehr als 0 und höchstens 100.");
  if (amt !== null && !(Number.isInteger(amt) && amt > 0 && amt <= 100_000)) bad("Betrag in Cent: 1 bis 100.000.");
  const duration = b.duration === "once" || b.duration === "repeating" || b.duration === "forever" ? b.duration : bad("Laufzeit: einmalig, mehrere Monate oder dauerhaft.");
  const months = duration === "repeating" ? int(b.months, 1, 36, "Monate: 1 bis 36.") : null;
  const max = b.maxRedemptions === null || b.maxRedemptions === undefined ? null : int(b.maxRedemptions, 1, 100_000, "Einlösungen: 1 bis 100.000.");
  const expires = b.expiresAt ? futureIso(b.expiresAt, c.now, "Das Ablaufdatum muss in der Zukunft liegen.") : null;
  const detail = { code, percentOff: pct, amountOff: amt, duration, months, maxRedemptions: max, expiresAt: expires };
  const promo = await audited(repo, { actor: a.id, actor_email: a.email, action: "coupon.create", target: code, detail }, async () => {
    const coupon = await stripe.post<StripeCoupon>("/coupons", {
      name: code, duration, duration_in_months: months, percent_off: pct, amount_off: amt, currency: amt !== null ? "eur" : undefined,
    });
    const p = await stripe.post<StripePromo>("/promotion_codes", {
      coupon: coupon.id, code, max_redemptions: max, expires_at: expires ? Math.floor(Date.parse(expires) / 1000) : undefined,
    });
    return { ...p, coupon: p.coupon ?? coupon };
  });
  return json({ coupon: promoOut(promo) });
}

async function deactivateCoupon(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const stripe = stripeOf(c);
  const id = /^promo_[A-Za-z0-9]+$/.test(c.params.id) ? c.params.id : bad("Ungültiger Gutschein.");
  await audited(repo, { actor: a.id, actor_email: a.email, action: "coupon.deactivate", target: id, detail: {} },
    () => stripe.post(`/promotion_codes/${id}`, { active: false }));
  return json({ ok: true });
}

const flagOut = (f: FlagRow) => ({ feature: f.feature, enabled: f.enabled, note: f.note, updatedAt: f.updated_at });

async function flags(c: Ctx) {
  await adminUser(c);
  return json({ flags: (await repoOf(c).flags()).map(flagOut) });
}

async function setFlag(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const b = await body<{ feature: string; enabled: boolean; note: string | null }>(c);
  const feature = isFeature(b.feature) ? b.feature : bad("Unbekannte Funktion.");
  if (typeof b.enabled !== "boolean") bad("Schalter: an oder aus.");
  const note = text(b.note, 200, "Notiz: höchstens 200 Zeichen.") || null;
  const flag = await audited(
    repo,
    { actor: a.id, actor_email: a.email, action: "flag.set", target: feature, detail: { enabled: b.enabled, note } },
    () => repo.setFlag(feature, b.enabled as boolean, note, a.id),
  );
  return json({ flag: flagOut(flag) });
}

const settingsOut = (s: SettingsRow) => ({ maintenance: s.maintenance, message: s.message, betaAll: s.beta_all });

async function settings(c: Ctx) {
  await adminUser(c);
  return json(settingsOut(await repoOf(c).settings()));
}

async function saveSettings(c: Ctx) {
  const a = await adminUser(c);
  const repo = repoOf(c);
  const b = await body<{ maintenance: boolean; message: string | null; betaAll: boolean }>(c);
  if (typeof b.maintenance !== "boolean" || typeof b.betaAll !== "boolean") bad("Wartung und Beta: an oder aus.");
  const next: SettingsRow = {
    maintenance: b.maintenance as boolean,
    message: text(b.message, 200, "Hinweis: höchstens 200 Zeichen.") || null,
    beta_all: b.betaAll as boolean,
  };
  const before = await repo.settings();
  const saved = await audited(
    repo,
    { actor: a.id, actor_email: a.email, action: "settings.save", target: null, detail: { before: settingsOut(before), after: settingsOut(next) } },
    () => repo.saveSettings(next, a.id),
  );
  return json(settingsOut(saved));
}

async function audit(c: Ctx) {
  await adminUser(c);
  const limit = Number(c.url.searchParams.get("limit") ?? 200);
  const rows = await repoOf(c).auditList(Number.isFinite(limit) ? limit : 200);
  return json({
    entries: rows.map((r) => ({ id: r.id, at: r.at, actor: r.actor_email ?? r.actor, action: r.action, target: r.target, detail: r.detail })),
  });
}

// ---------- Website-Statistik ----------

/*
 * Tagessummen der Website (Tabelle site_stats, angelegt und gefüllt von
 * worker/statistik.js im Hauptordner). Keine Kennungen, keine Personen: jede
 * Zeile ist „Tag, Art, Wert, Anzahl“. Lesen ohne Protokoll wie die Kennzahlen.
 */
const WEBSITE_KINDS = new Set(["view", "entry", "source", "campaign", "device", "country", "event", "lead_campaign"]);
const WEBSITE_DAYS = `SELECT day,
  SUM(CASE WHEN kind = 'view' THEN n ELSE 0 END) AS v,
  SUM(CASE WHEN kind = 'entry' THEN n ELSE 0 END) AS e,
  SUM(CASE WHEN kind = 'event' AND key LIKE '%:anfrage' THEN n ELSE 0 END) AS l,
  SUM(CASE WHEN kind = 'event' AND key = 'termin:kalender' THEN n ELSE 0 END) AS k
FROM site_stats WHERE day BETWEEN ?1 AND ?2 GROUP BY day ORDER BY day`;
const WEBSITE_TOTALS = "SELECT kind, key, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 GROUP BY kind, key";
/** Höchstens so viele Werte je Art (etwa fremde Domains); der Rest steht als „(weitere)“ da. */
export const WEBSITE_TOP = 100;
/** Längster Abruf: zwölf Monate samt gleich langem Vorzeitraum, mit Luft. */
const WEBSITE_MAX_DAYS = 800;

function dayParam(c: Ctx, name: string, fallback?: string): string {
  const v = c.url.searchParams.get(name) ?? fallback ?? "";
  const t = /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) bad(`Ungültiges Datum (${name}), erwartet JJJJ-MM-TT.`);
  return v;
}

async function website(c: Ctx) {
  await adminUser(c);
  const db = need(c.deps.env.STATS, "Die Website-Statistik ist auf dem Server noch nicht eingerichtet: Die Datenbank STATS fehlt (VEROEFFENTLICHUNG.md, Abschnitt „Website-Statistik“).");
  const from = dayParam(c, "from");
  const to = dayParam(c, "to");
  const since = dayParam(c, "since", from);
  if (since > from || from > to) bad("Der Zeitraum ist ungültig: since ≤ from ≤ to.");
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / DAY + 1 > WEBSITE_MAX_DAYS) {
    bad(`Der Zeitraum ist zu lang: höchstens ${WEBSITE_MAX_DAYS} Tage.`);
  }
  try {
    const [days, totals, first] = await Promise.all([
      db.prepare(WEBSITE_DAYS).bind(since, to).all<{ day: string; v: number; e: number; l: number; k: number }>(),
      db.prepare(WEBSITE_TOTALS).bind(from, to).all<{ kind: string; key: string; n: number }>(),
      db.prepare("SELECT MIN(day) AS first FROM site_stats").bind().first<{ first: string | null }>(),
    ]);
    const byKind: Record<string, [string, number][]> = {};
    for (const r of totals.results) if (WEBSITE_KINDS.has(r.kind)) (byKind[r.kind] ??= []).push([r.key, Number(r.n)]);
    const out: Record<string, Record<string, number>> = {};
    for (const [kind, rows] of Object.entries(byKind)) {
      rows.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const rest = rows.slice(WEBSITE_TOP).reduce((s, [, n]) => s + n, 0);
      out[kind] = Object.fromEntries(rest ? [...rows.slice(0, WEBSITE_TOP), ["(weitere)", rest]] : rows);
    }
    return json({
      from, to, since,
      first: first?.first ?? null,
      days: Object.fromEntries(days.results.map((r) => [r.day, { v: Number(r.v), e: Number(r.e), l: Number(r.l), k: Number(r.k) }])),
      totals: out,
    });
  } catch (e) {
    // Noch nie gezählt: Die Website legt die Tabelle beim ersten Aufruf selbst an.
    if (/no such table/i.test(e instanceof Error ? e.message : String(e))) return json({ from, to, since, first: null, days: {}, totals: {} });
    throw e;
  }
}

// ---------- Routen ----------

type Handler = (c: Ctx) => Promise<Response>;

const ROUTES: [string, RegExp, Handler][] = [
  ["GET", /^\/api\/status$/, status],
  ["GET", /^\/api\/me$/, me],
  ["DELETE", /^\/api\/account$/, deleteAccount],
  ["GET", /^\/api\/account\/export$/, exportAccount],
  ["POST", /^\/api\/billing\/checkout$/, checkout],
  ["POST", /^\/api\/billing\/portal$/, portal],
  ["GET", /^\/api\/billing\/invoices$/, invoices],
  ["POST", /^\/api\/stripe\/webhook$/, webhook],
  ["GET", /^\/api\/admin\/metrics$/, adminMetrics],
  ["GET", /^\/api\/admin\/users$/, adminUsers],
  ["POST", /^\/api\/admin\/grants$/, addGrant],
  ["DELETE", /^\/api\/admin\/grants\/([^/]+)$/, removeGrant],
  ["PUT", /^\/api\/admin\/overrides$/, setOverride],
  ["GET", /^\/api\/admin\/coupons$/, coupons],
  ["POST", /^\/api\/admin\/coupons$/, createCoupon],
  ["DELETE", /^\/api\/admin\/coupons\/([^/]+)$/, deactivateCoupon],
  ["GET", /^\/api\/admin\/flags$/, flags],
  ["PUT", /^\/api\/admin\/flags$/, setFlag],
  ["GET", /^\/api\/admin\/settings$/, settings],
  ["PUT", /^\/api\/admin\/settings$/, saveSettings],
  ["GET", /^\/api\/admin\/audit$/, audit],
  ["GET", /^\/api\/admin\/website$/, website],
];

export async function handleApi(req: Request, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  const matches = ROUTES.filter(([, p]) => p.test(url.pathname));
  if (!matches.length) return json({ error: "Diese Adresse gibt es nicht." }, 404);
  const hit = matches.find(([m]) => m === req.method);
  if (!hit) return json({ error: "Diese Methode ist hier nicht erlaubt." }, 405, { Allow: matches.map(([m]) => m).join(", ") });
  try {
    // Einziger Platzhalter in den Routen ist die ID am Ende.
    const id = url.pathname.match(hit[1])?.[1];
    const params: Record<string, string> = id ? { id: decodeURIComponent(id) } : {};
    return await hit[2]({ req, url, deps, now: (deps.now ?? Date.now)(), params });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    if (e instanceof URIError) return json({ error: "Ungültige Adresse." }, 400);
    if (e instanceof StripeError) {
      console.error("Stripe", e.status, e.code, e.message);
      return json({ error: "Der Zahlungsdienst antwortet gerade nicht wie erwartet. Bitte versuch es gleich noch einmal." }, 502);
    }
    console.error("API", e);
    return json({ error: "Auf dem Server ist etwas schiefgegangen. Bitte versuch es gleich noch einmal." }, 500);
  }
}
