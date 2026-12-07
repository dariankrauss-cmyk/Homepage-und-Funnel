"use client";

/**
 * Anmeldung über Supabase Auth (GoTrue, REST). Ohne Bibliothek, damit der
 * Build klein bleibt und jede Anfrage sichtbar ist. Der Token liegt wie bei
 * supabase-js im Gerätespeicher; die Inhaltsrichtlinie (CSP) verhindert
 * fremde Skripte, die ihn lesen könnten.
 */
import { storeAccessToken } from "../plans/client";
import { createSetting } from "../store/setting";
import { ACCOUNTS_ENABLED, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

export interface Session {
  access_token: string;
  refresh_token: string;
  /** Sekunden seit 1970 */
  expires_at: number;
  user: { id: string; email: string; confirmed: boolean; name?: string };
  /** vom Server bestätigt (api/me) */
  admin?: boolean;
  /** Über „Passwort vergessen“ angemeldet: neues Passwort steht noch aus. */
  recovery?: boolean;
}

export const SESSION_KEY = "cockpit-session";

function normalize(raw: unknown): Session | null {
  const o = raw as Partial<Session> | null;
  if (!o || typeof o.access_token !== "string" || typeof o.refresh_token !== "string" || !o.user?.id) return null;
  return {
    access_token: o.access_token, refresh_token: o.refresh_token, expires_at: Number(o.expires_at) || 0,
    user: { id: String(o.user.id), email: String(o.user.email ?? ""), confirmed: Boolean(o.user.confirmed), name: o.user.name ? String(o.user.name) : undefined },
    admin: o.admin === true,
    recovery: o.recovery === true,
  };
}

export const session = createSetting<Session | null>(SESSION_KEY, normalize, null);
export const useSession = () => (ACCOUNTS_ENABLED ? session.use() : null);

export class AuthError extends Error {
  /** HTTP-Status von GoTrue; 0 heißt: keine Verbindung. */
  constructor(message: string, public status = 0) {
    super(message);
  }
}

/** Meldungen von GoTrue in verständliches Deutsch. */
function message(status: number, body: Record<string, unknown>): string {
  const raw = String(body.msg ?? body.error_description ?? body.message ?? body.error ?? "");
  if (/invalid login credentials/i.test(raw)) return "E-Mail oder Passwort stimmt nicht.";
  if (/email not confirmed/i.test(raw)) return "Bitte bestätige zuerst deine E-Mail-Adresse. Der Link steht in der Willkommensmail.";
  if (/already registered|already exists/i.test(raw)) return "Für diese E-Mail-Adresse gibt es schon ein Konto. Melde dich an oder setze das Passwort zurück.";
  if (/password should be at least|weak password/i.test(raw)) return "Das Passwort ist zu schwach. Nimm mindestens 10 Zeichen.";
  if (/rate limit|too many/i.test(raw) || status === 429) return "Zu viele Versuche. Warte bitte einen Moment.";
  if (status >= 500) return "Der Anmeldedienst antwortet gerade nicht. Versuch es gleich noch einmal.";
  return raw || "Das hat nicht geklappt.";
}

async function gotrue(path: string, init: RequestInit & { token?: string } = {}): Promise<Record<string, unknown>> {
  if (!ACCOUNTS_ENABLED) throw new AuthError("Konten sind in dieser Fassung noch nicht freigeschaltet.");
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
      ...init,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        "Content-Type": "application/json",
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new AuthError("Keine Verbindung. Prüfe dein Internet und versuch es noch einmal.");
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new AuthError(message(res.status, body), res.status);
  return body;
}

function fromTokens(b: Record<string, unknown>): Session {
  const u = (b.user ?? {}) as Record<string, unknown>;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  return {
    access_token: String(b.access_token),
    refresh_token: String(b.refresh_token),
    expires_at: Number(b.expires_at) || Math.floor(Date.now() / 1000) + (Number(b.expires_in) || 3600),
    user: { id: String(u.id), email: String(u.email ?? ""), confirmed: Boolean(u.email_confirmed_at ?? u.confirmed_at), name: meta.name ? String(meta.name) : undefined },
  };
}

const redirect = () => `${window.location.origin}/cockpit/konto`;

export async function signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const b = await gotrue(`/signup?redirect_to=${encodeURIComponent(redirect())}`, { method: "POST", body: JSON.stringify({ email, password }) });
  if (b.access_token) {
    session.set(fromTokens(b));
    return { needsConfirmation: false };
  }
  return { needsConfirmation: true };
}

export async function signIn(email: string, password: string): Promise<Session> {
  const s = fromTokens(await gotrue("/token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) }));
  session.set(s);
  return s;
}

export async function requestReset(email: string): Promise<void> {
  await gotrue(`/recover?redirect_to=${encodeURIComponent(redirect())}`, { method: "POST", body: JSON.stringify({ email }) });
}

export async function resendConfirmation(email: string): Promise<void> {
  await gotrue("/resend", { method: "POST", body: JSON.stringify({ type: "signup", email }) });
}

/** Gültiger Zugangstoken, bei Bedarf erneuert. null ohne Anmeldung. */
export async function accessToken(): Promise<string | null> {
  const s = session.get();
  if (!s) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  try {
    const next = fromTokens(await gotrue("/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: s.refresh_token }) }));
    session.set({ ...next, admin: s.admin });
    return next.access_token;
  } catch (e) {
    // Nur abmelden, wenn GoTrue die Anmeldung wirklich ablehnt. Ohne Netz
    // bleibt die Sitzung, damit man offline nicht ausgeloggt wird.
    if (e instanceof AuthError && e.status >= 400 && e.status < 500) {
      session.set(null);
      await storeAccessToken(null);
    }
    return null;
  }
}

export async function updatePassword(password: string): Promise<void> {
  const token = await accessToken();
  if (!token) throw new AuthError("Bitte melde dich erneut an.");
  await gotrue("/user", { method: "PUT", token, body: JSON.stringify({ password }) });
  session.set((s) => (s ? { ...s, recovery: false } : s));
}

export async function updateProfile(name: string): Promise<void> {
  const token = await accessToken();
  if (!token) throw new AuthError("Bitte melde dich erneut an.");
  await gotrue("/user", { method: "PUT", token, body: JSON.stringify({ data: { name } }) });
  session.set((s) => (s ? { ...s, user: { ...s.user, name } } : s));
}

export async function signOut(): Promise<void> {
  const s = session.get();
  session.set(null);
  // Ohne Konto gilt wieder FREE; der Token des alten Kontos gehört nicht mehr hierher.
  await storeAccessToken(null);
  if (s) await gotrue("/logout", { method: "POST", token: s.access_token }).catch(() => undefined);
}

/**
 * Links aus E-Mails (Bestätigung, Passwort vergessen) kommen mit Tokens im
 * #-Teil der Adresse zurück. Übernimmt sie und entfernt sie aus der Adresse.
 */
export function takeSessionFromUrl(): { type: string } | null {
  const h = new URLSearchParams(window.location.hash.slice(1));
  const access = h.get("access_token");
  const refresh = h.get("refresh_token");
  if (!access || !refresh) return null;
  let user: Session["user"] = { id: "", email: "", confirmed: true };
  try {
    const p = JSON.parse(atob(access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    user = { id: String(p.sub), email: String(p.email ?? ""), confirmed: true };
  } catch {
    return null;
  }
  const type = h.get("type") ?? "signup";
  session.set({
    access_token: access, refresh_token: refresh, expires_at: Number(h.get("expires_at")) || Math.floor(Date.now() / 1000) + 3600, user,
    recovery: type === "recovery",
  });
  history.replaceState(null, "", window.location.pathname + window.location.search);
  return { type };
}
