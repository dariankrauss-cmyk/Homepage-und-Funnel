/**
 * Repo gegen Supabase: Datenbank über PostgREST, Konten über GoTrue.
 * Der service_role-Schlüssel umgeht RLS. Er liegt nur im Worker (Secret) und
 * wird nie an den Browser gegeben. Jede Abfrage filtert deshalb selbst nach
 * der Nutzer-ID, die vorher aus dem geprüften Zugangstoken kam.
 */
import type { Feature } from "../src/lib/plans/config";
import type {
  AuditInput, AuditRow, AuthUser, FlagRow, GrantRow, OverrideRow, Repo, SettingsRow, SubRow, UserRow,
} from "./repo";

export class RepoError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Werte für PostgREST-Filter: nur IDs aus Buchstaben, Ziffern, - und _. */
function safeId(v: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(v)) throw new RepoError("Ungültige Kennung.", 400);
  return v;
}

export function supabaseRepo(url: string, serviceKey: string, fetcher: typeof fetch = fetch): Repo {
  const base = url.replace(/\/$/, "");
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };

  async function rest<T>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
    const res = await fetcher(`${base}/rest/v1${path}`, {
      ...init,
      headers: { ...headers, ...(init.prefer ? { Prefer: init.prefer } : {}) },
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = text;
      try {
        msg = (JSON.parse(text) as { message?: string }).message ?? text;
      } catch {
        /* Text bleibt */
      }
      throw new RepoError(`Datenbank: ${msg || res.status}`, res.status);
    }
    return (text ? JSON.parse(text) : null) as T;
  }

  async function auth<T>(path: string, init: RequestInit = {}, token = serviceKey): Promise<{ ok: boolean; status: number; body: T }> {
    const res = await fetcher(`${base}/auth/v1${path}`, {
      ...init,
      headers: { apikey: serviceKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    const body = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, body };
  }

  const one = <T>(rows: T[] | null): T | null => (rows && rows.length ? rows[0] : null);
  const inList = (ids: string[]) => `in.(${ids.map(safeId).join(",")})`;
  const now = () => new Date().toISOString();

  return {
    async userFromToken(token) {
      // GoTrue prüft Signatur, Ablauf und ob das Konto noch existiert.
      const r = await auth<{ id?: string; email?: string; email_confirmed_at?: string | null; confirmed_at?: string | null }>("/user", {}, token);
      if (!r.ok || !r.body.id) return null;
      const u: AuthUser = { id: r.body.id, email: r.body.email ?? "", confirmed: Boolean(r.body.email_confirmed_at ?? r.body.confirmed_at) };
      return u;
    },

    async isAdmin(userId) {
      return Boolean(one(await rest<{ user_id: string }[]>(`/admins?user_id=eq.${safeId(userId)}&select=user_id`)));
    },

    async subscription(userId) {
      return one(await rest<SubRow[]>(`/subscriptions?user_id=eq.${safeId(userId)}&select=*`));
    },

    async subscriptionByCustomer(customerId) {
      return one(await rest<SubRow[]>(`/subscriptions?stripe_customer_id=eq.${safeId(customerId)}&select=*`));
    },

    async saveSubscription(userId, patch) {
      // Upsert: legt die Zeile an oder ändert nur die übergebenen Spalten.
      await rest(`/subscriptions?on_conflict=user_id`, {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify({ ...patch, user_id: userId, updated_at: now() }),
      });
    },

    async paidSubscriptions() {
      return rest<SubRow[]>(`/subscriptions?stripe_subscription_id=not.is.null&select=*`);
    },

    async grants(userIds) {
      if (!userIds.length) return [];
      return rest<GrantRow[]>(`/grants?user_id=${inList(userIds)}&select=*&order=created_at.desc`);
    },

    async addGrant(row) {
      const r = one(await rest<GrantRow[]>(`/grants`, { method: "POST", prefer: "return=representation", body: JSON.stringify(row) }));
      if (!r) throw new RepoError("Freischaltung wurde nicht gespeichert.", 500);
      return r;
    },

    async removeGrant(id) {
      return one(await rest<GrantRow[]>(`/grants?id=eq.${safeId(id)}`, { method: "DELETE", prefer: "return=representation" }));
    },

    async overrides(userIds) {
      if (!userIds.length) return [];
      return rest<OverrideRow[]>(`/feature_overrides?user_id=${inList(userIds)}&select=user_id,feature,enabled`);
    },

    async setOverride(userId, feature, value, by) {
      if (value === null) {
        await rest(`/feature_overrides?user_id=eq.${safeId(userId)}&feature=eq.${encodeURIComponent(feature)}`, { method: "DELETE", prefer: "return=minimal" });
        return;
      }
      await rest(`/feature_overrides?on_conflict=user_id,feature`, {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=minimal",
        body: JSON.stringify({ user_id: userId, feature, enabled: value, updated_at: now(), updated_by: by }),
      });
    },

    async flags() {
      return rest<FlagRow[]>(`/feature_flags?select=feature,enabled,note,updated_at&order=feature`);
    },

    async setFlag(feature: Feature, enabled, note, by) {
      const r = one(await rest<FlagRow[]>(`/feature_flags?on_conflict=feature`, {
        method: "POST",
        prefer: "resolution=merge-duplicates,return=representation",
        body: JSON.stringify({ feature, enabled, note, updated_at: now(), updated_by: by }),
      }));
      if (!r) throw new RepoError("Schalter wurde nicht gespeichert.", 500);
      return r;
    },

    async settings() {
      const r = one(await rest<SettingsRow[]>(`/app_settings?id=eq.true&select=maintenance,message,beta_all`));
      return r ?? { maintenance: false, message: null, beta_all: false };
    },

    async saveSettings(s, by) {
      const r = one(await rest<SettingsRow[]>(`/app_settings?id=eq.true&select=maintenance,message,beta_all`, {
        method: "PATCH",
        prefer: "return=representation",
        body: JSON.stringify({ maintenance: s.maintenance, message: s.message, beta_all: s.beta_all, updated_at: now(), updated_by: by }),
      }));
      if (!r) throw new RepoError("Einstellungen wurden nicht gespeichert.", 500);
      return r;
    },

    async audit(entry: AuditInput) {
      await rest(`/admin_audit_log`, { method: "POST", prefer: "return=minimal", body: JSON.stringify(entry) });
    },

    async auditList(limit) {
      const n = Math.max(1, Math.min(500, Math.floor(limit) || 200));
      return rest<AuditRow[]>(`/admin_audit_log?select=*&order=at.desc&limit=${n}`);
    },

    async claimEvent(id, type) {
      // Doppelte IDs werden still übergangen: Dann kommt keine Zeile zurück.
      const inserted = await rest<{ id: string }[]>(`/stripe_events?on_conflict=id`, {
        method: "POST",
        prefer: "resolution=ignore-duplicates,return=representation",
        body: JSON.stringify({ id, type }),
      });
      if (inserted && inserted.length) return "new";
      const seen = one(await rest<{ processed_at: string | null }[]>(`/stripe_events?id=eq.${safeId(id)}&select=processed_at`));
      return seen?.processed_at ? "done" : "retry";
    },

    async finishEvent(id) {
      await rest(`/stripe_events?id=eq.${safeId(id)}`, { method: "PATCH", prefer: "return=minimal", body: JSON.stringify({ processed_at: now() }) });
    },

    async findUsers(q) {
      return rest<UserRow[]>(`/rpc/admin_find_users`, { method: "POST", body: JSON.stringify({ q: q.slice(0, 120), max: 50 }) });
    },

    async accountCounts() {
      const r = one(await rest<{ accounts: number; new30: number }[]>(`/rpc/admin_account_counts`, { method: "POST", body: "{}" }));
      return { accounts: Number(r?.accounts ?? 0), new30: Number(r?.new30 ?? 0) };
    },

    async exportUser(userId) {
      const id = safeId(userId);
      const tables = [
        "profiles", "subscriptions", "task_versions", "days", "contacts", "key_vault", "goals", "reflections",
        "grants", "feature_overrides", "team_members",
      ];
      const out: Record<string, unknown> = {};
      for (const t of tables) out[t] = await rest<unknown[]>(`/${t}?user_id=eq.${id}&select=*`);
      const u = await auth<{ id?: string; email?: string; created_at?: string; last_sign_in_at?: string; user_metadata?: unknown }>(`/admin/users/${id}`);
      out.account = u.ok
        ? { id: u.body.id, email: u.body.email, created_at: u.body.created_at, last_sign_in_at: u.body.last_sign_in_at, user_metadata: u.body.user_metadata }
        : null;
      return out;
    },

    async deleteUser(userId) {
      // Löscht das Konto; alle Tabellen hängen mit "on delete cascade" daran.
      const r = await auth(`/admin/users/${safeId(userId)}`, { method: "DELETE" });
      if (!r.ok && r.status !== 404) throw new RepoError("Konto konnte nicht gelöscht werden.", r.status);
    },
  };
}
