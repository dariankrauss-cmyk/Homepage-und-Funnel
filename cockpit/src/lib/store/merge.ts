/**
 * Abgleichsregel zwischen Gerät und Server (Fehler 1 im Briefing).
 *
 * Eine Server-Antwort wird in den lokalen Stand eingearbeitet, nie darübergelegt:
 * - Ein Serverdatensatz ersetzt einen lokalen nur, wenn sein updatedAt neuer ist
 *   und der lokale nicht noch in der Warteschlange dieses Geräts steht.
 * - Ein Datensatz, der in der Antwort fehlt, bleibt lokal erhalten. Löschen
 *   kommt ausschließlich als Grabstein (deleted = true) mit neuerem updatedAt.
 */

export interface Stamped {
  updatedAt: number;
  deviceId: string;
  deleted?: boolean;
}

export function mergeRemote<T extends Stamped>(
  local: ReadonlyMap<string, T>,
  remote: ReadonlyMap<string, T>,
  pending: ReadonlySet<string>,
): Map<string, T> {
  const out = new Map(local);
  for (const [key, r] of remote) {
    const l = local.get(key);
    if (!l) {
      out.set(key, r);
      continue;
    }
    if (pending.has(key)) continue;
    if (r.updatedAt > l.updatedAt) out.set(key, r);
  }
  return out;
}
