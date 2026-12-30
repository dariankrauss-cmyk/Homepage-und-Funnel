/**
 * Server-Schnittstelle mit Attrappen statt Supabase und Stripe. Geprüft wird,
 * was zählt: Wer darf was, wird jede Admin-Aktion protokolliert, kommt jedes
 * Stripe-Ereignis genau einmal und in beliebiger Reihenfolge richtig an.
 */
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { verifyToken } from "../src/lib/plans/token";
import { computeMetrics, entitlementsFor, handleApi, TOKEN_TTL_SEC, WEBSITE_TOP, type Deps } from "./api";
import type { D1Like, D1Statement, Env } from "./env";
import type {
  AuditInput, AuditRow, AuthUser, FlagRow, GrantRow, OverrideRow, Repo, SettingsRow, SubRow, UserRow,
} from "./repo";
import {
  form, parsePrices, signPayload, StripeError, subscriptionPatch, verifyWebhook,
  type Params, type Stripe, type StripeSubscription,
} from "./stripe";

const NOW = Date.parse("2026-12-06T10:00:00Z");
const SEC = Math.floor(NOW / 1000);
const DAY = 86_400_000;
const isoAt = (ms: number) => new Date(ms).toISOString();

const U = "00000000-0000-4000-8000-000000000001";
const V = "00000000-0000-4000-8000-000000000002";
const ADMIN = "00000000-0000-4000-8000-0000000000ad";

const PRICES = { plus_month: "price_pm", plus_year: "price_py", premium_month: "price_xm", premium_year: "price_xy" };

// ---------- Attrappen ----------

function emptySub(userId: string): SubRow {
  return {
    user_id: userId, plan: "free", status: "none", stripe_customer_id: null, stripe_subscription_id: null, stripe_price_id: null,
    current_period_end: null, cancel_at_period_end: false, billing_interval: null, trial_end: null, started_at: null, canceled_at: null,
  };
}

class MemoryRepo implements Repo {
  users = new Map<string, AuthUser & { created_at: string }>();
  tokens = new Map<string, string>();
  admins = new Set<string>();
  subs = new Map<string, SubRow>();
  grantRows: GrantRow[] = [];
  overrideRows: OverrideRow[] = [];
  flagRows: FlagRow[] = [];
  settingsRow: SettingsRow = { maintenance: false, message: null, beta_all: false };
  auditRows: AuditRow[] = [];
  events = new Map<string, { type: string; processed: boolean }>();
  failAudit = false;
  failAddGrant = false;
  deleted: string[] = [];
  private seq = 0;

  addUser(id: string, email: string, token: string, confirmed = true) {
    this.users.set(id, { id, email, confirmed, created_at: isoAt(NOW - 10 * DAY) });
    this.tokens.set(token, id);
    this.subs.set(id, emptySub(id));
  }

  async userFromToken(token: string) {
    const id = this.tokens.get(token);
    const u = id ? this.users.get(id) : undefined;
    return u ? { id: u.id, email: u.email, confirmed: u.confirmed } : null;
  }
  async isAdmin(userId: string) {
    return this.admins.has(userId);
  }
  async subscription(userId: string) {
    return this.subs.get(userId) ?? null;
  }
  async subscriptionByCustomer(customerId: string) {
    return [...this.subs.values()].find((s) => s.stripe_customer_id === customerId) ?? null;
  }
  async saveSubscription(userId: string, patch: Partial<SubRow>) {
    this.subs.set(userId, { ...(this.subs.get(userId) ?? emptySub(userId)), ...patch, user_id: userId });
  }
  async paidSubscriptions() {
    return [...this.subs.values()].filter((s) => s.stripe_subscription_id);
  }
  async grants(userIds: string[]) {
    return this.grantRows.filter((g) => userIds.includes(g.user_id));
  }
  async addGrant(row: Omit<GrantRow, "id" | "created_at">) {
    if (this.failAddGrant) throw new Error("Datenbank: kaputt");
    const g: GrantRow = { ...row, id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, "0")}`, created_at: isoAt(NOW) };
    this.grantRows.push(g);
    return g;
  }
  async removeGrant(id: string) {
    const g = this.grantRows.find((x) => x.id === id) ?? null;
    this.grantRows = this.grantRows.filter((x) => x.id !== id);
    return g;
  }
  async overrides(userIds: string[]) {
    return this.overrideRows.filter((o) => userIds.includes(o.user_id));
  }
  async setOverride(userId: string, feature: OverrideRow["feature"], value: boolean | null) {
    this.overrideRows = this.overrideRows.filter((o) => !(o.user_id === userId && o.feature === feature));
    if (value !== null) this.overrideRows.push({ user_id: userId, feature, enabled: value });
  }
  async flags() {
    return this.flagRows;
  }
  async setFlag(feature: FlagRow["feature"], enabled: boolean, note: string | null) {
    this.flagRows = this.flagRows.filter((f) => f.feature !== feature);
    const f = { feature, enabled, note, updated_at: isoAt(NOW) };
    this.flagRows.push(f);
    return f;
  }
  async settings() {
    return { ...this.settingsRow };
  }
  async saveSettings(s: SettingsRow) {
    this.settingsRow = { ...s };
    return { ...s };
  }
  async audit(entry: AuditInput) {
    if (this.failAudit) throw new Error("Protokoll weg");
    this.auditRows.push({ ...entry, id: this.auditRows.length + 1, at: isoAt(NOW) });
  }
  async auditList(limit: number) {
    return [...this.auditRows].reverse().slice(0, limit);
  }
  async claimEvent(id: string, type: string) {
    const e = this.events.get(id);
    if (!e) {
      this.events.set(id, { type, processed: false });
      return "new" as const;
    }
    return e.processed ? ("done" as const) : ("retry" as const);
  }
  async finishEvent(id: string) {
    const e = this.events.get(id);
    if (e) e.processed = true;
  }
  async findUsers(q: string): Promise<UserRow[]> {
    return [...this.users.values()]
      .filter((u) => !q || u.email.includes(q.toLowerCase()) || u.id === q)
      .map((u) => {
        const s = this.subs.get(u.id) ?? emptySub(u.id);
        return { id: u.id, email: u.email, created_at: u.created_at, plan: s.plan, status: s.status, period_end: s.current_period_end, cancel_at_period_end: s.cancel_at_period_end };
      });
  }
  async accountCounts() {
    return { accounts: this.users.size, new30: [...this.users.values()].filter((u) => Date.parse(u.created_at) > NOW - 30 * DAY).length };
  }
  async exportUser(userId: string) {
    return { subscriptions: [this.subs.get(userId)], contacts: [{ id: "k1", ciphertext: "q83vEjRWeJA=" }] };
  }
  async deleteUser(userId: string) {
    this.deleted.push(userId);
    this.users.delete(userId);
    this.subs.delete(userId);
    this.grantRows = this.grantRows.filter((g) => g.user_id !== userId);
  }
}

interface Promo {
  id: string;
  code: string;
  active: boolean;
  times_redeemed: number;
  max_redemptions: number | null;
  expires_at: number | null;
  coupon: { id: string; percent_off: number | null; amount_off: number | null; duration: "once" | "repeating" | "forever"; duration_in_months: number | null };
}

class FakeStripe implements Stripe {
  calls: { method: string; path: string; params?: Params; idem?: string }[] = [];
  subs = new Map<string, StripeSubscription>();
  customers = new Set<string>();
  promos: Promo[] = [];
  coupons = new Map<string, Promo["coupon"]>();
  invoiceList: unknown[] = [];
  failGet: StripeError | null = null;
  private idem = new Map<string, unknown>();
  private n = 0;

  async get<T>(path: string, params?: Params): Promise<T> {
    this.calls.push({ method: "GET", path, params });
    if (this.failGet) {
      const e = this.failGet;
      this.failGet = null;
      throw e;
    }
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/subscriptions\/(sub_\w+)$/))) {
      const s = this.subs.get(m[1]);
      if (!s) throw new StripeError("No such subscription", 404, "resource_missing");
      return structuredClone(s) as T;
    }
    if (path === "/promotion_codes") {
      const code = params?.code as string | undefined;
      const data = this.promos.filter((p) => !code || (p.code.toLowerCase() === code.toLowerCase() && p.active));
      return { data } as T;
    }
    if (path === "/invoices") return { data: this.invoiceList } as T;
    throw new Error(`unerwartet: GET ${path}`);
  }

  async post<T>(path: string, params?: Params, opts?: { idempotencyKey?: string }): Promise<T> {
    this.calls.push({ method: "POST", path, params, idem: opts?.idempotencyKey });
    if (opts?.idempotencyKey && this.idem.has(opts.idempotencyKey)) return this.idem.get(opts.idempotencyKey) as T;
    let out: unknown;
    let m: RegExpMatchArray | null;
    if (path === "/customers") {
      const id = `cus_${++this.n}`;
      this.customers.add(id);
      out = { id };
    } else if (path === "/checkout/sessions") out = { id: "cs_1", url: "https://checkout.stripe.test/cs_1" };
    else if (path === "/billing_portal/sessions") out = { url: "https://billing.stripe.test/p_1" };
    else if (path === "/coupons") {
      const c: Promo["coupon"] = {
        id: `co_${++this.n}`, percent_off: (params?.percent_off as number | undefined) ?? null, amount_off: (params?.amount_off as number | undefined) ?? null,
        duration: params?.duration as Promo["coupon"]["duration"], duration_in_months: (params?.duration_in_months as number | undefined) ?? null,
      };
      this.coupons.set(c.id, c);
      out = c;
    } else if (path === "/promotion_codes") {
      const coupon = this.coupons.get(String(params?.coupon));
      if (!coupon) throw new StripeError("No such coupon", 404, "resource_missing");
      const p: Promo = {
        id: `promo_${++this.n}`, code: String(params?.code), active: true, times_redeemed: 0,
        max_redemptions: (params?.max_redemptions as number | undefined) ?? null, expires_at: (params?.expires_at as number | undefined) ?? null, coupon,
      };
      this.promos.push(p);
      out = { ...p, coupon: undefined };
    } else if ((m = path.match(/^\/promotion_codes\/(promo_\w+)$/))) {
      const p = this.promos.find((x) => x.id === m![1]);
      if (!p) throw new StripeError("No such promotion code", 404, "resource_missing");
      p.active = Boolean(params?.active);
      out = p;
    } else throw new Error(`unerwartet: POST ${path}`);
    if (opts?.idempotencyKey) this.idem.set(opts.idempotencyKey, out);
    return out as T;
  }

  async del<T>(path: string): Promise<T> {
    this.calls.push({ method: "DELETE", path });
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/subscriptions\/(sub_\w+)$/))) {
      const s = this.subs.get(m[1]);
      if (!s) throw new StripeError("No such subscription", 404, "resource_missing");
      s.status = "canceled";
      return s as T;
    }
    if ((m = path.match(/^\/customers\/(cus_\w+)$/))) {
      if (!this.customers.delete(m[1])) throw new StripeError("No such customer", 404, "resource_missing");
      return { deleted: true } as T;
    }
    throw new Error(`unerwartet: DELETE ${path}`);
  }
}

function stripeSub(over: Partial<StripeSubscription> & { price?: string; periodEnd?: number } = {}): StripeSubscription {
  const { price = PRICES.plus_month, periodEnd = SEC + 20 * 86_400, ...rest } = over;
  return {
    id: "sub_1", customer: "cus_1", status: "active", cancel_at_period_end: false, trial_end: null,
    start_date: SEC - 10 * 86_400, canceled_at: null, metadata: { user_id: U },
    items: { data: [{ current_period_end: periodEnd, price: { id: price } }] },
    ...rest,
  };
}

// ---------- Aufbau ----------

let repo: MemoryRepo;
let stripe: FakeStripe;
let env: Env;
let pub: JsonWebKey;
const WH = "whsec_test";

async function keys() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return { priv: await crypto.subtle.exportKey("jwk", pair.privateKey), pub: await crypto.subtle.exportKey("jwk", pair.publicKey) };
}

beforeEach(async () => {
  repo = new MemoryRepo();
  stripe = new FakeStripe();
  repo.addUser(U, "u@example.test", "tok-u");
  repo.addUser(V, "v@example.test", "tok-v");
  repo.addUser(ADMIN, "admin@example.test", "tok-admin");
  repo.admins.add(ADMIN);
  const k = await keys();
  pub = k.pub;
  env = {
    STRIPE_PRICES: JSON.stringify(PRICES),
    STRIPE_WEBHOOK_SECRET: WH,
    ENTITLEMENTS_PRIVATE_JWK: JSON.stringify(k.priv),
    APP_URL: "https://cockpit.example.test",
    TRIAL_DAYS: "14",
  };
});

const deps = (over: Partial<Deps> = {}): Deps => ({ env, repo, stripe, now: () => NOW, ...over });

function call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; d?: Deps } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.body !== undefined) {
    body = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body);
    headers["Content-Type"] = "application/json";
  }
  return handleApi(new Request(`https://cockpit.example.test${path}`, { method, headers, body }), opts.d ?? deps());
}

async function read<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

async function hook(event: unknown, opts: { secret?: string; t?: number } = {}) {
  const raw = JSON.stringify(event);
  const t = opts.t ?? SEC;
  const sig = await signPayload(opts.secret ?? WH, t, raw);
  return handleApi(
    new Request("https://cockpit.example.test/api/stripe/webhook", { method: "POST", headers: { "Stripe-Signature": `t=${t},v1=${sig}` }, body: raw }),
    deps(),
  );
}

// ---------- Stripe-Hilfen ----------

describe("Stripe-Hilfen", () => {
  it("kodiert verschachtelte Werte wie Stripe sie erwartet", () => {
    const out = form({ mode: "subscription", line_items: [{ price: "price_1", quantity: 1 }], metadata: { user_id: "u" }, skip: undefined, expand: ["data.coupon"] });
    expect(out).toEqual([
      "mode=subscription",
      `${encodeURIComponent("line_items[0][price]")}=price_1`,
      `${encodeURIComponent("line_items[0][quantity]")}=1`,
      `${encodeURIComponent("metadata[user_id]")}=u`,
      `${encodeURIComponent("expand[0]")}=data.coupon`,
    ]);
  });

  it("prüft die Webhook-Signatur: richtig, falsch, zu alt, verändert, fehlend", async () => {
    const body = '{"id":"evt_1"}';
    const sig = await signPayload(WH, SEC, body);
    expect(await verifyWebhook(`t=${SEC},v1=${sig}`, body, WH, SEC)).toBe(true);
    expect(await verifyWebhook(`t=${SEC},v1=deadbeef,v1=${sig}`, body, WH, SEC)).toBe(true);
    expect(await verifyWebhook(`t=${SEC},v1=${sig}`, body, "whsec_anders", SEC)).toBe(false);
    expect(await verifyWebhook(`t=${SEC},v1=${sig}`, body, WH, SEC + 301)).toBe(false);
    expect(await verifyWebhook(`t=${SEC},v1=${sig}`, '{"id":"evt_2"}', WH, SEC)).toBe(false);
    expect(await verifyWebhook(null, body, WH, SEC)).toBe(false);
    expect(await verifyWebhook(`v1=${sig}`, body, WH, SEC)).toBe(false);
  });

  it("übersetzt Preise und Status in Tarif und Abo-Zeile", () => {
    const prices = parsePrices(JSON.stringify(PRICES));
    expect(prices.get("price_xy")).toEqual({ plan: "premium", interval: "year" });
    expect(parsePrices("kein json").size).toBe(0);
    const p = subscriptionPatch(stripeSub({ price: "price_xy", status: "past_due", periodEnd: SEC + 100 }), prices);
    expect(p).toMatchObject({ plan: "premium", status: "past_due", billing_interval: "year", current_period_end: isoAt((SEC + 100) * 1000) });
    expect(subscriptionPatch(stripeSub({ status: "incomplete_expired" }), prices)?.status).toBe("canceled");
    expect(subscriptionPatch(stripeSub({ status: "paused" }), prices)?.status).toBe("unpaid");
    expect(subscriptionPatch(stripeSub({ price: "price_fremd" }), prices)).toBeNull();
  });
});

// ---------- Freischaltungen ----------

describe("entitlementsFor", () => {
  const settings: SettingsRow = { maintenance: false, message: null, beta_all: false };
  const sub = (over: Partial<SubRow>): SubRow => ({ ...emptySub(U), ...over });

  it("ohne Abo FREE, mit PLUS-Abo PLUS", () => {
    expect(entitlementsFor(null, [], [], [], settings, NOW).plan).toBe("free");
    const e = entitlementsFor(sub({ plan: "plus", status: "active", stripe_subscription_id: "sub_1" }), [], [], [], settings, NOW);
    expect(e.plan).toBe("plus");
    expect(e.features).toContain("reports.pdf");
    expect(e.limits.contacts).toBe(500);
  });

  it("Freischaltung gilt bis zum Ablauf, offene Beta gibt PREMIUM", () => {
    const g = (until: string | null): GrantRow => ({ id: "g", user_id: U, plan: "premium", features: [], until, reason: "Beta", created_at: isoAt(NOW), created_by: ADMIN });
    expect(entitlementsFor(null, [g(isoAt(NOW + DAY))], [], [], settings, NOW).plan).toBe("premium");
    expect(entitlementsFor(null, [g(isoAt(NOW - DAY))], [], [], settings, NOW).plan).toBe("free");
    const beta = entitlementsFor(null, [], [], [], { ...settings, beta_all: true }, NOW);
    expect(beta.plan).toBe("premium");
    expect(beta.via).toBe("grant");
  });

  it("Ausnahme schaltet eine Funktion zu, globaler Schalter nimmt sie allen weg", () => {
    const e = entitlementsFor(
      sub({ plan: "plus", status: "active" }), [],
      [{ user_id: U, feature: "goal.simulator", enabled: true }],
      [{ feature: "reports.pdf", enabled: false, note: null, updated_at: isoAt(NOW) }],
      settings, NOW,
    );
    expect(e.features).toContain("goal.simulator");
    expect(e.features).not.toContain("reports.pdf");
  });

  it("übergeht unbekannte Funktionen und Tarife aus der Datenbank", () => {
    const e = entitlementsFor(
      null,
      [{ id: "g", user_id: U, plan: "gold" as never, features: ["fliegen" as never], until: null, reason: "x", created_at: isoAt(NOW), created_by: null }],
      [{ user_id: U, feature: "zaubern" as never, enabled: true }], [], settings, NOW,
    );
    expect(e.plan).toBe("free");
    expect(e.features).not.toContain("zaubern");
    expect(e.features).not.toContain("fliegen");
  });
});

// ---------- Allgemein ----------

describe("Routen", () => {
  it("antwortet auf Unbekanntes mit 404 und falscher Methode mit 405", async () => {
    expect((await call("GET", "/api/gibtsnicht")).status).toBe(404);
    const r = await call("POST", "/api/me");
    expect(r.status).toBe(405);
    expect(r.headers.get("Allow")).toBe("GET");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });

  it("Status geht ohne Anmeldung und ohne Datenbank", async () => {
    expect(await read(await call("GET", "/api/status", { d: deps({ repo: null }) }))).toEqual({ maintenance: false, message: null });
    repo.settingsRow = { maintenance: true, message: "Kurz Pause", beta_all: false };
    expect(await read(await call("GET", "/api/status"))).toEqual({ maintenance: true, message: "Kurz Pause" });
  });

  it("ohne eingerichteten Server antwortet /api mit 503 statt halb zu funktionieren", async () => {
    const r = await call("GET", "/api/me", { token: "tok-u", d: deps({ repo: null }) });
    expect(r.status).toBe(503);
    expect((await read(r)).error).toMatch(/noch nicht eingerichtet/);
  });

  it("lehnt kaputtes JSON und zu große Anfragen ab", async () => {
    expect((await call("POST", "/api/admin/grants", { token: "tok-admin", body: "{kaputt" })).status).toBe(400);
    expect((await call("POST", "/api/admin/grants", { token: "tok-admin", body: "x".repeat(70_000) })).status).toBe(413);
  });
});

// ---------- Konto ----------

describe("/api/me", () => {
  it("verlangt einen gültigen Zugangstoken", async () => {
    expect((await call("GET", "/api/me")).status).toBe(401);
    expect((await call("GET", "/api/me", { token: "gefälscht" })).status).toBe(401);
  });

  it("liefert Konto und einen signierten, befristeten Freischaltungs-Token", async () => {
    await repo.saveSubscription(U, {
      plan: "plus", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", billing_interval: "month",
      current_period_end: isoAt(NOW + 20 * DAY),
    });
    const r = await read<{ me: Record<string, unknown>; token: string }>(await call("GET", "/api/me", { token: "tok-u" }));
    expect(r.me).toMatchObject({ id: U, email: "u@example.test", admin: false, plan: "plus", status: "active", interval: "month" });
    const p = await verifyToken(r.token, pub, SEC);
    expect(p?.sub).toBe(U);
    expect(p?.ent.plan).toBe("plus");
    expect(p?.exp).toBe(SEC + TOKEN_TTL_SEC);
    // Nach Ablauf gilt der Token nicht mehr; ein fremder Schlüssel auch nicht.
    expect(await verifyToken(r.token, pub, SEC + TOKEN_TTL_SEC + 1)).toBeNull();
    expect(await verifyToken(r.token, (await keys()).pub, SEC)).toBeNull();
  });

  it("FREE ohne Abo zeigt Status 'none', Admin wird erkannt", async () => {
    const r = await read<{ me: Record<string, unknown> }>(await call("GET", "/api/me", { token: "tok-admin" }));
    expect(r.me).toMatchObject({ plan: "free", status: "none", admin: true, periodEnd: null });
  });

  it("ohne Signaturschlüssel kein Token", async () => {
    env.ENTITLEMENTS_PRIVATE_JWK = undefined;
    expect((await call("GET", "/api/me", { token: "tok-u" })).status).toBe(503);
  });
});

describe("Konto löschen und exportieren", () => {
  it("verlangt die Bestätigung LÖSCHEN", async () => {
    expect((await call("DELETE", "/api/account", { token: "tok-u", body: { confirm: "ja" } })).status).toBe(400);
    expect(repo.deleted).toEqual([]);
  });

  it("beendet Abo und Stripe-Kunden, dann das Konto", async () => {
    stripe.customers.add("cus_1");
    stripe.subs.set("sub_1", stripeSub());
    await repo.saveSubscription(U, { plan: "plus", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" });
    const r = await call("DELETE", "/api/account", { token: "tok-u", body: { confirm: "LÖSCHEN" } });
    expect(r.status).toBe(200);
    expect(stripe.calls.map((x) => `${x.method} ${x.path}`)).toEqual(["DELETE /subscriptions/sub_1", "DELETE /customers/cus_1"]);
    expect(repo.deleted).toEqual([U]);
  });

  it("übersteht bei Stripe schon gelöschte Objekte", async () => {
    await repo.saveSubscription(U, { plan: "plus", status: "active", stripe_customer_id: "cus_weg", stripe_subscription_id: "sub_weg" });
    expect((await call("DELETE", "/api/account", { token: "tok-u", body: { confirm: "LÖSCHEN" } })).status).toBe(200);
    expect(repo.deleted).toEqual([U]);
  });

  it("löscht nichts, solange Stripe nicht erreichbar ist: kein Abo ohne Konto", async () => {
    await repo.saveSubscription(U, { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "active", plan: "plus" });
    const r = await call("DELETE", "/api/account", { token: "tok-u", body: { confirm: "LÖSCHEN" }, d: deps({ stripe: null }) });
    expect(r.status).toBe(503);
    expect(repo.deleted).toEqual([]);
  });

  it("exportiert die Serverdaten mit Hinweis zur Verschlüsselung", async () => {
    const r = await read(await call("GET", "/api/account/export", { token: "tok-u" }));
    expect(r.hinweis).toMatch(/verschlüsselt/);
    expect(r.contacts).toEqual([{ id: "k1", ciphertext: "q83vEjRWeJA=" }]);
  });
});

// ---------- Zahlungen ----------

describe("Checkout", () => {
  const buy = (body: unknown, token = "tok-u", d?: Deps) => call("POST", "/api/billing/checkout", { token, body, d });

  it("prüft Tarif, Intervall, Preis und E-Mail-Bestätigung", async () => {
    expect((await buy({ plan: "plus", interval: "month" }, "")).status).toBe(401);
    expect((await buy({ plan: "free", interval: "month" })).status).toBe(400);
    expect((await buy({ plan: "team", interval: "month" })).status).toBe(400);
    expect((await buy({ plan: "gold", interval: "month" })).status).toBe(400);
    expect((await buy({ plan: "plus", interval: "woche" })).status).toBe(400);
    env.STRIPE_PRICES = JSON.stringify({ plus_month: "price_pm" });
    expect((await buy({ plan: "premium", interval: "year" })).status).toBe(503);
    repo.users.get(U)!.confirmed = false;
    expect((await buy({ plan: "plus", interval: "month" })).status).toBe(403);
    expect(stripe.calls).toEqual([]);
  });

  it("legt den Kunden einmal an, mit Probezeit beim ersten Abo", async () => {
    const r = await read<{ url: string }>(await buy({ plan: "plus", interval: "year" }));
    expect(r.url).toBe("https://checkout.stripe.test/cs_1");
    const cust = stripe.calls.find((x) => x.path === "/customers")!;
    expect(cust.idem).toBe(`customer-${U}`);
    expect(repo.subs.get(U)?.stripe_customer_id).toBe("cus_1");
    const s = stripe.calls.find((x) => x.path === "/checkout/sessions")!.params!;
    expect(s).toMatchObject({
      mode: "subscription", customer: "cus_1", client_reference_id: U, line_items: [{ price: "price_py", quantity: 1 }],
      success_url: "https://cockpit.example.test/cockpit/tarif?checkout=ok", cancel_url: "https://cockpit.example.test/cockpit/tarif?checkout=abbruch",
      subscription_data: { metadata: { user_id: U, plan: "plus" }, trial_period_days: 14 }, allow_promotion_codes: true,
    });
    expect(s.automatic_tax).toBeUndefined();
    expect(s.consent_collection).toBeUndefined();
    // Zweiter Versuch: derselbe Kunde, kein neuer.
    await buy({ plan: "plus", interval: "year" });
    expect(stripe.calls.filter((x) => x.path === "/customers")).toHaveLength(1);
  });

  it("keine zweite Probezeit nach einem früheren Abo; Steuer, wenn eingeschaltet", async () => {
    env.STRIPE_AUTOMATIC_TAX = "1";
    await repo.saveSubscription(U, { stripe_customer_id: "cus_9", stripe_subscription_id: "sub_alt", status: "canceled", plan: "plus", started_at: isoAt(NOW - 90 * DAY) });
    await buy({ plan: "premium", interval: "month" });
    const s = stripe.calls.find((x) => x.path === "/checkout/sessions")!.params as Record<string, Record<string, unknown>>;
    expect(s.subscription_data.trial_period_days).toBeUndefined();
    expect(s.automatic_tax).toEqual({ enabled: true });
    expect(s.customer_update).toEqual({ address: "auto", name: "auto" });
    expect(stripe.calls.some((x) => x.path === "/customers")).toBe(false);
  });

  it("verlangt die Zustimmung im Checkout, wenn ein Text hinterlegt ist", async () => {
    env.STRIPE_CONSENT_TEXT = "  Ich stimme den AGB zu und verlange den sofortigen Beginn.  ";
    await buy({ plan: "plus", interval: "month" });
    const s = stripe.calls.find((x) => x.path === "/checkout/sessions")!.params as Record<string, unknown>;
    expect(s.consent_collection).toEqual({ terms_of_service: "required" });
    expect(s.custom_text).toEqual({ terms_of_service_acceptance: { message: "Ich stimme den AGB zu und verlange den sofortigen Beginn." } });
  });

  it("verweigert ein zweites Abo neben einem laufenden", async () => {
    for (const status of ["active", "trialing", "past_due", "unpaid", "incomplete"] as const) {
      await repo.saveSubscription(U, { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status, plan: "plus" });
      expect((await buy({ plan: "premium", interval: "month" })).status).toBe(409);
    }
    expect(stripe.calls.some((x) => x.path === "/checkout/sessions")).toBe(false);
  });

  it("prüft Gutscheine vorab und setzt sie direkt ein", async () => {
    expect((await buy({ plan: "plus", interval: "month", coupon: "GIBTSNICHT" })).status).toBe(400);
    expect((await buy({ plan: "plus", interval: "month", coupon: "<script>" })).status).toBe(400);
    stripe.promos.push({ id: "promo_7", code: "START20", active: true, times_redeemed: 0, max_redemptions: null, expires_at: null, coupon: { id: "co_1", percent_off: 20, amount_off: null, duration: "once", duration_in_months: null } });
    expect((await buy({ plan: "plus", interval: "month", coupon: "start20" })).status).toBe(200);
    const s = stripe.calls.find((x) => x.path === "/checkout/sessions")!.params!;
    expect(s.discounts).toEqual([{ promotion_code: "promo_7" }]);
    expect(s.allow_promotion_codes).toBeUndefined();
  });

  it("pausiert Käufe während der Wartung, die Abo-Verwaltung nicht", async () => {
    repo.settingsRow = { maintenance: true, message: null, beta_all: false };
    const r = await buy({ plan: "plus", interval: "month" });
    expect(r.status).toBe(503);
    expect((await read(r)).error).toMatch(/Wartung/);
    await repo.saveSubscription(U, { stripe_customer_id: "cus_1" });
    const p = await read<{ url: string }>(await call("POST", "/api/billing/portal", { token: "tok-u" }));
    expect(p.url).toBe("https://billing.stripe.test/p_1");
    expect(stripe.calls.find((x) => x.path === "/billing_portal/sessions")!.params).toMatchObject({ customer: "cus_1", return_url: "https://cockpit.example.test/cockpit/tarif" });
  });

  it("Abo-Verwaltung ohne Kunde: 404; Fehler bei Stripe: 502 mit klarem Satz", async () => {
    expect((await call("POST", "/api/billing/portal", { token: "tok-u" })).status).toBe(404);
    stripe.promos = [];
    stripe.failGet = new StripeError("kaputt", 500);
    const r = await buy({ plan: "plus", interval: "month", coupon: "START20" });
    expect(r.status).toBe(502);
    expect((await read(r)).error).toMatch(/Zahlungsdienst/);
  });
});

describe("Rechnungen", () => {
  it("ohne Kunde leer, sonst ohne Entwürfe", async () => {
    expect(await read(await call("GET", "/api/billing/invoices", { token: "tok-u" }))).toEqual({ invoices: [] });
    await repo.saveSubscription(U, { stripe_customer_id: "cus_1" });
    stripe.invoiceList = [
      { id: "in_1", number: "PL-0001", created: SEC, total: 1490, currency: "eur", status: "paid", invoice_pdf: "https://pay.stripe.test/in_1.pdf" },
      { id: "in_2", number: null, created: SEC, total: 1490, currency: "eur", status: "draft" },
    ];
    const r = await read<{ invoices: Record<string, unknown>[] }>(await call("GET", "/api/billing/invoices", { token: "tok-u" }));
    expect(r.invoices).toEqual([{ id: "in_1", number: "PL-0001", date: isoAt(NOW), total: 1490, currency: "eur", status: "paid", pdf: "https://pay.stripe.test/in_1.pdf" }]);
  });
});

// ---------- Webhook ----------

describe("Stripe-Webhook", () => {
  beforeEach(async () => {
    await repo.saveSubscription(U, { stripe_customer_id: "cus_1" });
  });

  it("weist falsche Signaturen ab und ändert nichts", async () => {
    stripe.subs.set("sub_1", stripeSub());
    const e = { id: "evt_1", type: "customer.subscription.updated", data: { object: { id: "sub_1" } } };
    expect((await hook(e, { secret: "whsec_falsch" })).status).toBe(400);
    expect((await hook(e, { t: SEC - 600 })).status).toBe(400);
    expect(repo.subs.get(U)?.plan).toBe("free");
    expect(repo.events.size).toBe(0);
  });

  it("schaltet nach dem Kauf frei und verarbeitet jedes Ereignis genau einmal", async () => {
    stripe.subs.set("sub_1", stripeSub({ price: PRICES.premium_year }));
    const e = { id: "evt_1", type: "checkout.session.completed", data: { object: { mode: "subscription", subscription: "sub_1", client_reference_id: U, customer: "cus_1" } } };
    const r = await read(await hook(e));
    expect(r).toEqual({ received: true, result: "saved" });
    expect(repo.subs.get(U)).toMatchObject({ plan: "premium", status: "active", billing_interval: "year", stripe_subscription_id: "sub_1" });
    const fetched = stripe.calls.length;
    expect(await read(await hook(e))).toEqual({ received: true, duplicate: true });
    expect(stripe.calls.length).toBe(fetched);
  });

  it("holt den Stand frisch: alte Ereignisse in falscher Reihenfolge schaden nicht", async () => {
    // Stripe-Stand: gekündigt zum Periodenende. Das ältere "active"-Ereignis kommt zuletzt an.
    stripe.subs.set("sub_1", stripeSub({ cancel_at_period_end: true }));
    await hook({ id: "evt_neu", type: "customer.subscription.updated", data: { object: { id: "sub_1", cancel_at_period_end: true } } });
    await hook({ id: "evt_alt", type: "customer.subscription.updated", data: { object: { id: "sub_1", cancel_at_period_end: false } } });
    expect(repo.subs.get(U)?.cancel_at_period_end).toBe(true);
  });

  it("Zahlung fehlgeschlagen: Status past_due (neues Rechnungsformat)", async () => {
    stripe.subs.set("sub_1", stripeSub({ status: "past_due" }));
    await hook({ id: "evt_2", type: "invoice.payment_failed", data: { object: { id: "in_1", parent: { subscription_details: { subscription: "sub_1" } } } } });
    expect(repo.subs.get(U)?.status).toBe("past_due");
  });

  it("ein spätes Ereignis zum alten Abo überschreibt kein neues laufendes", async () => {
    await repo.saveSubscription(U, { plan: "premium", status: "active", stripe_subscription_id: "sub_neu" });
    stripe.subs.set("sub_alt", stripeSub({ id: "sub_alt", status: "canceled", canceled_at: SEC - DAY / 1000 }));
    const r = await read(await hook({ id: "evt_3", type: "customer.subscription.deleted", data: { object: { id: "sub_alt" } } }));
    expect(r.result).toBe("stale");
    expect(repo.subs.get(U)).toMatchObject({ plan: "premium", status: "active", stripe_subscription_id: "sub_neu" });
  });

  it("fremder Kunde oder unbekannter Preis ändern nichts", async () => {
    stripe.subs.set("sub_1", stripeSub({ metadata: { user_id: V } }));
    expect((await read(await hook({ id: "evt_4", type: "customer.subscription.updated", data: { object: { id: "sub_1" } } }))).result).toBe("conflict");
    stripe.subs.set("sub_1", stripeSub({ price: "price_fremd" }));
    expect((await read(await hook({ id: "evt_5", type: "customer.subscription.updated", data: { object: { id: "sub_1" } } }))).result).toBe("unknown-price");
    expect(repo.subs.get(U)?.plan).toBe("free");
    expect(repo.subs.get(V)?.plan).toBe("free");
  });

  it("bei einem Fehler wiederholt Stripe, und der zweite Versuch gelingt", async () => {
    stripe.subs.set("sub_1", stripeSub());
    stripe.failGet = new StripeError("Zeitüberschreitung", 500);
    const e = { id: "evt_6", type: "customer.subscription.created", data: { object: { id: "sub_1" } } };
    expect((await hook(e)).status).toBe(502);
    expect(repo.events.get("evt_6")?.processed).toBe(false);
    expect((await read(await hook(e))).result).toBe("saved");
    expect(repo.subs.get(U)?.plan).toBe("plus");
  });

  it("andere Ereignisse werden nur quittiert", async () => {
    expect(await read(await hook({ id: "evt_7", type: "customer.created", data: { object: { id: "cus_2" } } }))).toEqual({ received: true, result: "ignored" });
  });
});

// ---------- Verwaltung ----------

describe("Verwaltung: Zugriff", () => {
  const routes: [string, string, unknown?][] = [
    ["GET", "/api/admin/metrics"], ["GET", "/api/admin/users?q="], ["POST", "/api/admin/grants", {}],
    ["DELETE", "/api/admin/grants/00000000-0000-4000-8000-000000000009", {}], ["PUT", "/api/admin/overrides", {}],
    ["GET", "/api/admin/coupons"], ["POST", "/api/admin/coupons", {}], ["DELETE", "/api/admin/coupons/promo_1"],
    ["GET", "/api/admin/flags"], ["PUT", "/api/admin/flags", {}], ["GET", "/api/admin/settings"], ["PUT", "/api/admin/settings", {}],
    ["GET", "/api/admin/audit"], ["GET", "/api/admin/website?from=2026-12-01&to=2026-12-06"],
  ];

  it("ohne Anmeldung 401, ohne Admin-Recht 403, nichts protokolliert und nichts geändert", async () => {
    for (const [m, p, b] of routes) {
      expect((await call(m, p, { body: b })).status, `${m} ${p}`).toBe(401);
      expect((await call(m, p, { token: "tok-u", body: b })).status, `${m} ${p}`).toBe(403);
    }
    expect(repo.auditRows).toEqual([]);
    expect(stripe.calls).toEqual([]);
  });
});

describe("Verwaltung: Freischaltungen und Ausnahmen", () => {
  const grant = (body: unknown) => call("POST", "/api/admin/grants", { token: "tok-admin", body });

  it("protokolliert zuerst und wirkt sofort auf /api/me", async () => {
    const r = await read<{ grant: Record<string, unknown> }>(await grant({ userId: U, plan: "premium", features: [], until: isoAt(NOW + 90 * DAY), reason: "Beta-Zugang" }));
    expect(r.grant).toMatchObject({ plan: "premium", reason: "Beta-Zugang", createdBy: ADMIN });
    expect(repo.auditRows).toHaveLength(1);
    expect(repo.auditRows[0]).toMatchObject({ actor: ADMIN, actor_email: "admin@example.test", action: "grant.add", target: U });
    const me = await read<{ me: { plan: string } }>(await call("GET", "/api/me", { token: "tok-u" }));
    expect(me.me.plan).toBe("premium");
  });

  it("prüft Eingaben, bevor irgendetwas passiert", async () => {
    const cases = [
      { userId: "kein-uuid", plan: "plus", reason: "x" },
      { userId: U, plan: "gold", reason: "x" },
      { userId: U, plan: null, features: [], reason: "x" },
      { userId: U, features: ["fliegen"], reason: "x" },
      { userId: U, plan: "plus", until: isoAt(NOW - DAY), reason: "x" },
      { userId: U, plan: "plus", reason: "" },
      { userId: U, plan: "plus", reason: "x".repeat(141) },
    ];
    for (const c of cases) expect((await grant(c)).status, JSON.stringify(c)).toBe(400);
    expect(repo.auditRows).toEqual([]);
    expect(repo.grantRows).toEqual([]);
  });

  it("ohne Protokoll keine Änderung", async () => {
    repo.failAudit = true;
    const r = await grant({ userId: U, plan: "plus", reason: "Kulanz" });
    expect(r.status).toBe(503);
    expect((await read(r)).error).toMatch(/Protokoll/);
    expect(repo.grantRows).toEqual([]);
  });

  it("schlägt die Aktion fehl, steht auch das im Protokoll", async () => {
    repo.failAddGrant = true;
    expect((await grant({ userId: U, plan: "plus", reason: "Kulanz" })).status).toBe(500);
    expect(repo.auditRows.map((a) => a.action)).toEqual(["grant.add", "grant.add.failed"]);
    expect(repo.auditRows[1].detail.error).toMatch(/kaputt/);
  });

  it("entfernt Freischaltungen mit Grund; Unbekanntes ergibt 404", async () => {
    const g = await read<{ grant: { id: string } }>(await grant({ userId: U, features: ["goal.simulator"], reason: "Test" }));
    expect((await call("DELETE", `/api/admin/grants/${g.grant.id}`, { token: "tok-admin", body: { reason: "Test vorbei" } })).status).toBe(200);
    expect(repo.grantRows).toEqual([]);
    expect(repo.auditRows.at(-1)).toMatchObject({ action: "grant.remove", target: g.grant.id, detail: { reason: "Test vorbei" } });
    expect((await call("DELETE", `/api/admin/grants/${g.grant.id}`, { token: "tok-admin", body: {} })).status).toBe(404);
  });

  it("setzt und entfernt Ausnahmen pro Funktion", async () => {
    const set = (value: boolean | null) => call("PUT", "/api/admin/overrides", { token: "tok-admin", body: { userId: U, feature: "forecasting", value, reason: "Pilot" } });
    expect((await set(true)).status).toBe(200);
    let me = await call("GET", "/api/me", { token: "tok-u" });
    expect((await verifyToken((await read<{ token: string }>(me)).token, pub, SEC))?.ent.features).toContain("forecasting");
    expect((await set(null)).status).toBe(200);
    me = await call("GET", "/api/me", { token: "tok-u" });
    expect((await verifyToken((await read<{ token: string }>(me)).token, pub, SEC))?.ent.features).not.toContain("forecasting");
    expect(repo.auditRows.map((a) => [a.action, a.detail.value])).toEqual([["override.set", true], ["override.set", null]]);
    expect((await call("PUT", "/api/admin/overrides", { token: "tok-admin", body: { userId: U, feature: "fliegen", value: true } })).status).toBe(400);
  });

  it("Nutzersuche liefert Freischaltungen je Konto und protokolliert ohne Suchbegriff", async () => {
    await grant({ userId: V, plan: "plus", reason: "Partner" });
    const r = await read<{ users: { id: string; grants: unknown[] }[] }>(await call("GET", "/api/admin/users?q=v%40example", { token: "tok-admin" }));
    expect(r.users.map((u) => u.id)).toEqual([V]);
    expect(r.users[0].grants).toHaveLength(1);
    const log = repo.auditRows.find((a) => a.action === "users.search")!;
    expect(log.detail).toEqual({ mitSuchbegriff: true });
    expect(JSON.stringify(log)).not.toContain("v@example");
  });
});

describe("Verwaltung: Schalter, Betrieb, Protokoll", () => {
  it("globaler Schalter nimmt eine Funktion allen weg", async () => {
    await repo.saveSubscription(U, { plan: "plus", status: "active", stripe_subscription_id: "sub_1" });
    const r = await read<{ flag: Record<string, unknown> }>(await call("PUT", "/api/admin/flags", { token: "tok-admin", body: { feature: "reports.pdf", enabled: false, note: "Fehler im PDF" } }));
    expect(r.flag).toMatchObject({ feature: "reports.pdf", enabled: false, note: "Fehler im PDF" });
    const me = await read<{ token: string }>(await call("GET", "/api/me", { token: "tok-u" }));
    expect((await verifyToken(me.token, pub, SEC))?.ent.features).not.toContain("reports.pdf");
    expect(repo.auditRows.at(-1)).toMatchObject({ action: "flag.set", target: "reports.pdf" });
  });

  it("Betrieb: Wartung und offene Beta mit Vorher und Nachher im Protokoll", async () => {
    const r = await read(await call("PUT", "/api/admin/settings", { token: "tok-admin", body: { maintenance: true, message: "Update bis 18 Uhr", betaAll: true } }));
    expect(r).toEqual({ maintenance: true, message: "Update bis 18 Uhr", betaAll: true });
    expect(repo.auditRows.at(-1)?.detail).toEqual({
      before: { maintenance: false, message: null, betaAll: false },
      after: { maintenance: true, message: "Update bis 18 Uhr", betaAll: true },
    });
    const me = await read<{ me: { plan: string } }>(await call("GET", "/api/me", { token: "tok-v" }));
    expect(me.me.plan).toBe("premium");
    expect((await call("PUT", "/api/admin/settings", { token: "tok-admin", body: { maintenance: "ja", betaAll: false } })).status).toBe(400);
  });

  it("Protokoll zeigt die neuesten Einträge zuerst, mit E-Mail des Admins", async () => {
    await call("PUT", "/api/admin/flags", { token: "tok-admin", body: { feature: "analytics.advanced", enabled: false, note: null } });
    await call("PUT", "/api/admin/flags", { token: "tok-admin", body: { feature: "analytics.advanced", enabled: true, note: null } });
    const r = await read<{ entries: { actor: string; detail: { enabled: boolean } }[] }>(await call("GET", "/api/admin/audit?limit=1", { token: "tok-admin" }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ actor: "admin@example.test", detail: { enabled: true } });
  });
});

describe("Verwaltung: Gutscheine", () => {
  const create = (body: unknown) => call("POST", "/api/admin/coupons", { token: "tok-admin", body });

  it("legt Rabatt und Code bei Stripe an und protokolliert", async () => {
    const r = await read<{ coupon: Record<string, unknown> }>(await create({ code: "herbst-25", percentOff: 25, amountOff: null, duration: "repeating", months: 3, maxRedemptions: 100, expiresAt: isoAt(NOW + 30 * DAY) }));
    expect(r.coupon).toMatchObject({ code: "HERBST-25", percentOff: 25, duration: "repeating", months: 3, maxRedemptions: 100, active: true });
    expect(stripe.calls.find((x) => x.path === "/coupons")!.params).toMatchObject({ name: "HERBST-25", percent_off: 25, duration: "repeating", duration_in_months: 3 });
    expect(stripe.calls.find((x) => x.path === "/promotion_codes")!.params).toMatchObject({ code: "HERBST-25", max_redemptions: 100, expires_at: Math.floor((NOW + 30 * DAY) / 1000) });
    expect(repo.auditRows.at(-1)).toMatchObject({ action: "coupon.create", target: "HERBST-25" });
  });

  it("verlangt genau eine Rabattart und gültige Werte", async () => {
    for (const c of [
      { code: "A", percentOff: 10, duration: "once" },
      { code: "BEIDE", percentOff: 10, amountOff: 500, duration: "once" },
      { code: "KEINER", duration: "once" },
      { code: "ZUVIEL", percentOff: 150, duration: "once" },
      { code: "CENT", amountOff: 4.5, duration: "once" },
      { code: "DAUER", percentOff: 10, duration: "immer" },
      { code: "MONATE", percentOff: 10, duration: "repeating", months: 0 },
    ]) expect((await create(c)).status, JSON.stringify(c)).toBe(400);
    expect(stripe.calls).toEqual([]);
    expect(repo.auditRows).toEqual([]);
  });

  it("listet und deaktiviert Codes", async () => {
    await create({ code: "FEST10", amountOff: 1000, duration: "once" });
    const list = await read<{ coupons: { id: string; code: string; amountOff: number | null }[] }>(await call("GET", "/api/admin/coupons", { token: "tok-admin" }));
    expect(list.coupons).toMatchObject([{ code: "FEST10", amountOff: 1000, percentOff: null, duration: "once", redemptions: 0, active: true }]);
    expect((await call("DELETE", `/api/admin/coupons/${list.coupons[0].id}`, { token: "tok-admin" })).status).toBe(200);
    expect(stripe.promos[0].active).toBe(false);
    expect(repo.auditRows.at(-1)).toMatchObject({ action: "coupon.deactivate", target: list.coupons[0].id });
    expect((await call("DELETE", "/api/admin/coupons/kein-code", { token: "tok-admin" })).status).toBe(400);
  });
});

describe("Kennzahlen", () => {
  const s = (over: Partial<SubRow>): SubRow => ({ ...emptySub(U), stripe_subscription_id: "sub", billing_interval: "month", ...over });
  const d = (iso: string) => new Date(iso).toISOString();

  it("rechnet MRR, ARR und Kündigungsquote nachvollziehbar", () => {
    const m = computeMetrics([
      s({ plan: "plus", status: "active", started_at: d("2026-01-01") }),
      s({ plan: "premium", status: "active", billing_interval: "year", started_at: d("2026-03-01") }),
      s({ plan: "plus", status: "trialing", started_at: d("2026-12-01"), trial_end: d("2026-12-15") }),
      s({ plan: "plus", status: "past_due", started_at: d("2026-06-01") }),
      s({ plan: "premium", status: "canceled", started_at: d("2026-02-01"), canceled_at: d("2026-11-20") }),
      s({ plan: "plus", status: "canceled", billing_interval: "year", started_at: d("2025-01-01"), canceled_at: d("2026-10-01") }),
      s({ plan: "plus", status: "active", started_at: d("2026-11-20") }),
    ], { accounts: 40, new30: 6 }, NOW);
    // 1490 + 29900/12 (gerundet 2492) + 1490 (past_due zählt noch) + 1490
    expect(m.mrr).toBe(6962);
    expect(m.arr).toBe(6962 * 12);
    expect(m).toMatchObject({ payingCustomers: 4, trialing: 1, pastDue: 1, byPlan: { plus: 3, premium: 1 }, startOfPeriod: 4, canceled30: 1, churn30: 0.25, accounts: 40, newAccounts30: 6 });
  });

  it("ohne zahlende Kunden keine erfundene Quote", () => {
    expect(computeMetrics([], { accounts: 0, new30: 0 }, NOW)).toMatchObject({ mrr: 0, churn30: null, payingCustomers: 0 });
  });

  it("Route liefert die Kennzahlen nur für Admins", async () => {
    await repo.saveSubscription(U, { plan: "plus", status: "active", stripe_subscription_id: "sub_1", billing_interval: "month", started_at: isoAt(NOW - 60 * DAY) });
    const r = await read<{ mrr: number; accounts: number }>(await call("GET", "/api/admin/metrics", { token: "tok-admin" }));
    expect(r.mrr).toBe(1490);
    expect(r.accounts).toBe(3);
  });
});

// ---------- Website-Statistik ----------

/*
 * Echte SQL-Datenbank (SQLite aus Node) mit der Tabelle, die der Worker der
 * Website anlegt. Die Tabellendefinition kommt aus worker/statistik.js im
 * Hauptordner, damit Schreiben und Lesen nicht auseinanderlaufen.
 */
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): { run(...v: unknown[]): unknown; all(...v: unknown[]): Record<string, unknown>[]; get(...v: unknown[]): Record<string, unknown> | undefined };
}
const SITE_WORKER = readFileSync(new URL("../../worker/statistik.js", import.meta.url), "utf8");
const CREATE_TABLE = /const ANLEGEN = `([^`]+)`/.exec(SITE_WORKER)?.[1] ?? "";

function sqliteD1(db: SqliteDb): D1Like {
  const stmt = (sql: string, values: unknown[] = []): D1Statement => ({
    bind: (...v: unknown[]) => stmt(sql, v),
    all: async <T,>() => ({ results: db.prepare(sql).all(...values).map((r) => ({ ...r })) as T[] }),
    first: async <T,>() => {
      const r = db.prepare(sql).get(...values);
      return (r ? { ...r } : null) as T | null;
    },
  });
  return { prepare: (sql: string) => stmt(sql) };
}

describe("Website-Statistik", () => {
  let Sqlite: new (path: string) => SqliteDb;
  let db: SqliteDb;
  const stats = () => deps({ env: { ...env, STATS: sqliteD1(db) } });
  const get = (q: string, d = stats()) => call("GET", `/api/admin/website?${q}`, { token: "tok-admin", d });
  const add = (rows: [day: string, kind: string, key: string, n: number][]) => {
    const ins = db.prepare("INSERT INTO site_stats (day, kind, key, n) VALUES (?, ?, ?, ?)");
    for (const r of rows) ins.run(...r);
  };

  beforeAll(async () => {
    const name = "node:sqlite";
    ({ DatabaseSync: Sqlite } = (await import(/* @vite-ignore */ name)) as { DatabaseSync: typeof Sqlite });
  });
  beforeEach(() => {
    expect(CREATE_TABLE).toContain("CREATE TABLE IF NOT EXISTS site_stats");
    db = new Sqlite(":memory:");
    db.exec(CREATE_TABLE);
  });

  it("liefert Tageswerte samt Vorzeitraum und Summen nur für den Zeitraum", async () => {
    add([
      ["2026-11-20", "entry", "/", 3],
      ["2026-11-25", "view", "/", 12], ["2026-11-25", "entry", "/", 5], ["2026-11-25", "event", "leitfaden:anfrage", 1],
      ["2026-12-01", "view", "/", 30], ["2026-12-01", "view", "/termin/", 10], ["2026-12-01", "entry", "/", 9],
      ["2026-12-01", "source", "instagram", 6], ["2026-12-01", "source", "direkt", 3],
      ["2026-12-01", "event", "termin:anfrage", 2], ["2026-12-01", "event", "finanz-check:anfrage", 1],
      ["2026-12-01", "event", "termin:kalender", 1], ["2026-12-01", "event", "termin:start", 4],
      ["2026-12-01", "campaign", "instagram|bio", 4], ["2026-12-01", "lead_campaign", "instagram|bio", 1],
      ["2026-12-06", "device", "mobil", 2], ["2026-12-06", "country", "DE", 2], ["2026-12-06", "unbekannt", "x", 9],
    ]);
    const res = await get("from=2026-11-30&to=2026-12-06&since=2026-11-23");
    expect(res.status).toBe(200);
    expect(await read(res)).toEqual({
      from: "2026-11-30", to: "2026-12-06", since: "2026-11-23", first: "2026-11-20",
      days: {
        "2026-11-25": { v: 12, e: 5, l: 1, k: 0 },
        "2026-12-01": { v: 40, e: 9, l: 3, k: 1 },
        "2026-12-06": { v: 0, e: 0, l: 0, k: 0 },
      },
      totals: {
        view: { "/": 30, "/termin/": 10 },
        entry: { "/": 9 },
        source: { instagram: 6, direkt: 3 },
        event: { "termin:start": 4, "termin:anfrage": 2, "finanz-check:anfrage": 1, "termin:kalender": 1 },
        campaign: { "instagram|bio": 4 },
        lead_campaign: { "instagram|bio": 1 },
        device: { mobil: 2 },
        country: { DE: 2 },
      },
    });
  });

  it("ohne Vorzeitraum gilt from, noch nie gezählt ist leer statt eines Fehlers", async () => {
    add([["2026-12-02", "view", "/", 1]]);
    expect(await read(await get("from=2026-12-02&to=2026-12-02"))).toMatchObject({ since: "2026-12-02", days: { "2026-12-02": { v: 1 } } });
    db = new Sqlite(":memory:");
    const leer = await get("from=2026-12-01&to=2026-12-06");
    expect(leer.status).toBe(200);
    expect(await read(leer)).toEqual({ from: "2026-12-01", to: "2026-12-06", since: "2026-12-01", first: null, days: {}, totals: {} });
  });

  it("viele Werte einer Art: die größten einzeln, der Rest als „(weitere)“", async () => {
    add(Array.from({ length: WEBSITE_TOP + 5 }, (_, i) => ["2026-12-03", "source", `seite-${String(i).padStart(3, "0")}.de`, i + 1] as [string, string, string, number]));
    const r = await read<{ totals: { source: Record<string, number> } }>(await get("from=2026-12-01&to=2026-12-06"));
    expect(Object.keys(r.totals.source)).toHaveLength(WEBSITE_TOP + 1);
    expect(r.totals.source["(weitere)"]).toBe(1 + 2 + 3 + 4 + 5);
    expect(r.totals.source[`seite-${WEBSITE_TOP + 4}.de`]).toBe(WEBSITE_TOP + 5);
  });

  it("prüft Datum und Zeitraum", async () => {
    for (const q of ["from=2026-02-30&to=2026-03-01", "from=abc&to=2026-12-06", "to=2026-12-06", "from=2026-12-07&to=2026-12-06",
      "from=2026-12-01&to=2026-12-06&since=2026-12-02", "from=2025-01-01&to=2026-12-06&since=2024-01-01"]) {
      expect((await get(q)).status, q).toBe(400);
    }
    expect((await get("from=2024-10-28&to=2026-12-06&since=2024-10-28")).status).toBe(200);
  });

  it("nur für Admins, ohne Datenbank ein klarer Hinweis", async () => {
    expect((await call("GET", "/api/admin/website?from=2026-12-01&to=2026-12-06", { token: "tok-u", d: stats() })).status).toBe(403);
    const ohne = await get("from=2026-12-01&to=2026-12-06", deps());
    expect(ohne.status).toBe(503);
    expect((await read<{ error: string }>(ohne)).error).toMatch(/Website-Statistik ist auf dem Server noch nicht eingerichtet/);
    expect(repo.auditRows).toEqual([]);
  });
});
