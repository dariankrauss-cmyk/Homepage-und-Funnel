"use client";

/**
 * Website-Statistik vom Worker (GET /api/admin/website). Ob jemand Admin ist,
 * prüft der Worker bei jeder Anfrage selbst; der Browser zeigt nur an.
 */
import type { WebsiteData, WebsiteQuery } from "../domain/website";
import { api } from "./api";

export function websiteStats(q: WebsiteQuery): Promise<WebsiteData> {
  const p = new URLSearchParams({ from: q.from, to: q.to });
  if (q.since) p.set("since", q.since);
  return api<WebsiteData>(`/admin/website?${p}`);
}
