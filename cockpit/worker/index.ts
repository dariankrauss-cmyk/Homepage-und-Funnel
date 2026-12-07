/**
 * Einstieg des Cloudflare Workers. Nur /api/* läuft durch diesen Code
 * (wrangler.jsonc: assets.run_worker_first); alle Seiten kommen unverändert
 * als statische Dateien aus out/.
 */
import { handleApi, type Deps } from "./api";
import type { Env } from "./env";
import { stripeClient } from "./stripe";
import { supabaseRepo } from "./supabase";

export function depsFrom(env: Env): Deps {
  return {
    env,
    repo: env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? supabaseRepo(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : null,
    stripe: env.STRIPE_SECRET_KEY ? stripeClient(env.STRIPE_SECRET_KEY) : null,
  };
}

const worker = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) return handleApi(req, depsFrom(env));
    if (env.ASSETS) return env.ASSETS.fetch(req);
    return new Response("Nicht gefunden", { status: 404 });
  },
};

export default worker;
