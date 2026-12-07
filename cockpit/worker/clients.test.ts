/**
 * Die beiden Netzwerk-Clients gegen ein aufgezeichnetes fetch: Stimmen
 * Adressen, Kopfzeilen und Fehlerbehandlung? Kein echter Dienst nötig.
 */
import { describe, expect, it } from "vitest";
import { StripeError, stripeClient } from "./stripe";
import { RepoError, supabaseRepo } from "./supabase";

interface Seen {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

function recorder(reply: (s: Seen) => { status?: number; body?: unknown }) {
  const seen: Seen[] = [];
  const fetcher = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const s: Seen = {
      url: String(input),
      method: init.method ?? "GET",
      headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>)),
      body: init.body === undefined || init.body === null ? undefined : String(init.body),
    };
    seen.push(s);
    const r = reply(s);
    const text = r.body === undefined ? "" : JSON.stringify(r.body);
    return new Response(text, { status: r.status ?? 200 });
  }) as typeof fetch;
  return { seen, fetcher };
}

describe("Stripe-Client", () => {
  it("sendet Schlüssel, feste API-Fassung und Idempotenz-Schlüssel", async () => {
    const { seen, fetcher } = recorder(() => ({ body: { id: "cus_1" } }));
    const s = stripeClient("sk_test_x", fetcher);
    await s.post("/customers", { email: "a@b.test", metadata: { user_id: "u1" } }, { idempotencyKey: "customer-u1" });
    expect(seen[0].url).toBe("https://api.stripe.com/v1/customers");
    expect(seen[0].method).toBe("POST");
    expect(seen[0].headers).toMatchObject({ Authorization: "Bearer sk_test_x", "Stripe-Version": "2025-03-31.basil", "Idempotency-Key": "customer-u1" });
    expect(seen[0].body).toBe("email=a%40b.test&metadata%5Buser_id%5D=u1");
  });

  it("hängt Abfragen bei GET an die Adresse, DELETE ohne Inhalt", async () => {
    const { seen, fetcher } = recorder(() => ({ body: { data: [] } }));
    const s = stripeClient("sk_test_x", fetcher);
    await s.get("/promotion_codes", { code: "START20", active: true, limit: 1 });
    await s.del("/customers/cus_1");
    expect(seen[0].url).toBe("https://api.stripe.com/v1/promotion_codes?code=START20&active=true&limit=1");
    expect(seen[0].body).toBeUndefined();
    expect(seen[1].method).toBe("DELETE");
    expect(seen[1].body).toBeUndefined();
    expect(seen[1].headers["Idempotency-Key"]).toBeUndefined();
  });

  it("macht aus Stripe-Fehlern StripeError mit Status und Code", async () => {
    const { fetcher } = recorder(() => ({ status: 404, body: { error: { message: "No such customer", code: "resource_missing" } } }));
    const err = await stripeClient("sk_test_x", fetcher).del("/customers/cus_x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StripeError);
    expect(err).toMatchObject({ status: 404, code: "resource_missing", message: "No such customer" });
  });
});

describe("Supabase-Repo", () => {
  const URL_ = "https://projekt.supabase.test";
  const KEY = "service-role-key";

  it("prüft Zugangstoken bei GoTrue mit dem Token der Person", async () => {
    const { seen, fetcher } = recorder((s) =>
      s.headers.Authorization === "Bearer gut"
        ? { body: { id: "00000000-0000-4000-8000-000000000001", email: "u@example.test", email_confirmed_at: "2026-12-01T00:00:00Z" } }
        : { status: 401, body: { msg: "invalid JWT" } });
    const repo = supabaseRepo(URL_, KEY, fetcher);
    expect(await repo.userFromToken("gut")).toEqual({ id: "00000000-0000-4000-8000-000000000001", email: "u@example.test", confirmed: true });
    expect(await repo.userFromToken("schlecht")).toBeNull();
    expect(seen[0].url).toBe(`${URL_}/auth/v1/user`);
    expect(seen[0].headers.apikey).toBe(KEY);
  });

  it("schreibt Abos als Upsert und nur die übergebenen Spalten", async () => {
    const { seen, fetcher } = recorder(() => ({ status: 201 }));
    await supabaseRepo(URL_, KEY, fetcher).saveSubscription("00000000-0000-4000-8000-000000000001", { plan: "plus", status: "active" });
    expect(seen[0].url).toBe(`${URL_}/rest/v1/subscriptions?on_conflict=user_id`);
    expect(seen[0].headers).toMatchObject({ Prefer: "resolution=merge-duplicates,return=minimal", Authorization: `Bearer ${KEY}` });
    const body = JSON.parse(seen[0].body!);
    expect(Object.keys(body).sort()).toEqual(["plan", "status", "updated_at", "user_id"]);
  });

  it("Stripe-Ereignis: neu, wiederholt oder erledigt", async () => {
    let processed: string | null = null;
    let exists = false;
    const { fetcher } = recorder((s) => {
      if (s.method === "POST") {
        if (exists) return { status: 201, body: [] };
        exists = true;
        return { status: 201, body: [{ id: "evt_1" }] };
      }
      return { body: [{ processed_at: processed }] };
    });
    const repo = supabaseRepo(URL_, KEY, fetcher);
    expect(await repo.claimEvent("evt_1", "invoice.paid")).toBe("new");
    expect(await repo.claimEvent("evt_1", "invoice.paid")).toBe("retry");
    processed = "2026-12-06T10:00:00Z";
    expect(await repo.claimEvent("evt_1", "invoice.paid")).toBe("done");
  });

  it("lässt keine Filter-Tricks in Kennungen durch", async () => {
    const { seen, fetcher } = recorder(() => ({ body: [] }));
    const repo = supabaseRepo(URL_, KEY, fetcher);
    await expect(repo.subscription("x&user_id=neq.0")).rejects.toBeInstanceOf(RepoError);
    await expect(repo.grants(["ok-1", "a,b)"])).rejects.toBeInstanceOf(RepoError);
    expect(seen).toEqual([]);
    expect(await repo.grants([])).toEqual([]);
  });

  it("meldet Datenbankfehler mit der Meldung von PostgREST", async () => {
    const { fetcher } = recorder(() => ({ status: 409, body: { message: "duplicate key value" } }));
    await expect(supabaseRepo(URL_, KEY, fetcher).audit({ actor: "a", actor_email: null, action: "x", target: null, detail: {} }))
      .rejects.toMatchObject({ status: 409, message: "Datenbank: duplicate key value" });
  });

  it("Konto löschen über die Admin-Schnittstelle; schon gelöscht ist kein Fehler", async () => {
    const { seen, fetcher } = recorder(() => ({ status: 404, body: {} }));
    await supabaseRepo(URL_, KEY, fetcher).deleteUser("00000000-0000-4000-8000-000000000001");
    expect(seen[0]).toMatchObject({ method: "DELETE", url: `${URL_}/auth/v1/admin/users/00000000-0000-4000-8000-000000000001` });
  });
});
