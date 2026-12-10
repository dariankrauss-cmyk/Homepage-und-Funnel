/* Echte SQL-Datenbank (SQLite aus Node) mit der Schnittstelle von Cloudflare D1,
   damit die Tests dieselben Befehle ausführen wie der Worker. */
import { DatabaseSync } from "node:sqlite";

export function d1() {
  const db = new DatabaseSync(":memory:");
  const flach = (zeile) => (zeile ? { ...zeile } : null);
  const befehl = (sql, werte = []) => ({
    bind: (...w) => befehl(sql, w),
    ausfuehren: () => db.prepare(sql).run(...werte),
    async run() {
      const r = db.prepare(sql).run(...werte);
      return { success: true, meta: { changes: r.changes } };
    },
    async all() {
      return { success: true, results: db.prepare(sql).all(...werte).map(flach) };
    },
    async first(spalte) {
      const zeile = flach(db.prepare(sql).get(...werte));
      return zeile && spalte ? zeile[spalte] : zeile;
    },
  });
  return {
    prepare: (sql) => befehl(sql),
    async batch(liste) {
      db.exec("BEGIN");
      try {
        const out = liste.map((b) => b.ausfuehren());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    /* Für Prüfungen in den Tests: alle Zeilen als { "art key": n } */
    zeilen() {
      try {
        return Object.fromEntries(
          db.prepare("SELECT day, kind, key, n FROM site_stats ORDER BY kind, key").all().map((z) => [`${z.kind} ${z.key}`, z.n]),
        );
      } catch {
        return {};
      }
    },
    tage() {
      try {
        return db.prepare("SELECT DISTINCT day FROM site_stats").all().map((z) => z.day);
      } catch {
        return [];
      }
    },
  };
}
