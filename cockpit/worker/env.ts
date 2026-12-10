/**
 * Umgebung des Workers. Geheimnisse (SECRET) setzt man mit
 * "wrangler secret put NAME", nie in wrangler.jsonc und nie im Browser-Code.
 * Fehlt etwas, antworten die betroffenen Endpunkte mit 503 und einem Satz,
 * statt halb zu funktionieren.
 */
export interface Env {
  /** Statische Seiten aus out/ (wrangler.jsonc, assets.binding). */
  ASSETS?: { fetch(req: Request): Promise<Response> };
  /** https://<projekt>.supabase.co */
  SUPABASE_URL?: string;
  /** SECRET: service_role-Schlüssel. Umgeht RLS, deshalb nur hier. */
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** SECRET: sk_live_… oder sk_test_… */
  STRIPE_SECRET_KEY?: string;
  /** SECRET: whsec_… aus dem Stripe-Webhook-Endpunkt */
  STRIPE_WEBHOOK_SECRET?: string;
  /** JSON: {"plus_month":"price_…","plus_year":"price_…","premium_month":"price_…","premium_year":"price_…"} */
  STRIPE_PRICES?: string;
  /** "1": Stripe Tax berechnet die Umsatzsteuer (vorher in Stripe einrichten). */
  STRIPE_AUTOMATIC_TAX?: string;
  /**
   * Zustimmungstext im Checkout, z. B. zu AGB und sofortigem Beginn (Widerruf).
   * Gesetzt: Kaufen geht erst nach dem Haken. Vorher in Stripe unter
   * Settings > Public details die AGB-Adresse eintragen. Höchstens 1200 Zeichen.
   */
  STRIPE_CONSENT_TEXT?: string;
  /** Probezeit in Tagen für das erste Abo, z. B. "14". Leer: keine. */
  TRIAL_DAYS?: string;
  /** SECRET: privater ES256-Schlüssel als JWK (JSON) zum Signieren der Freischaltungen. */
  ENTITLEMENTS_PRIVATE_JWK?: string;
  /** Öffentliche Adresse, z. B. https://cockpit.example.de (für Rücksprünge aus Stripe). */
  APP_URL?: string;
  /**
   * Besucherstatistik der Website: D1-Datenbank „website-statistik“
   * (wrangler.jsonc, d1_databases). Schreiben tut nur der Worker der Website
   * (worker/statistik.js im Hauptordner), das Cockpit liest nur.
   */
  STATS?: D1Like;
}

/** Was das Cockpit von Cloudflare D1 braucht: lesen mit Platzhaltern. */
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
export interface D1Like {
  prepare(sql: string): D1Statement;
}
