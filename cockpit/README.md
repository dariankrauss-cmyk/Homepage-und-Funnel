# Cockpit (Arbeitstitel)

Akquise messen statt schätzen: Tagesplanung mit Zählern, Dashboard mit
Quoten und Trends, später Namensliste (NPL), Abgleich zwischen Geräten und
Tarife. Der Name ist ein Platzhalter und steht nur in `src/lib/brand.ts`.

## Stand

| Bereich | Stand |
| --- | --- |
| Tagesplanung, Dashboard, Daten (Übernahme und Sicherung) | fertig, nur auf diesem Gerät |
| Fachlogik aus dem Prototyp (Aufgaben, Performance, Quoten, Kontakte, Importe) | portiert und getestet |
| Verschlüsselung der Kontakte (Weg B) | Logik fertig, Oberfläche folgt mit der NPL |
| Datenbank-Schema mit Zugriffsregeln (Supabase) | fertig und getestet, noch nicht eingespielt |
| Anmeldung, Abgleich, Offline-Betrieb | offen (M1/M3) |
| NPL, Analytics, Ziele, Reflexion | noch nicht übernommen (M2) |
| Tarife, Homepage, Rechtstexte | offen (M4/M5) |

Bis zur Anmeldung liegen alle Daten nur im Browser (`localStorage`,
Schlüssel `cockpit-v1`). Die App sagt das selbst und bietet unter „Daten“ eine
Sicherung an.

## Starten und prüfen

```bash
cd cockpit
npm install
npm run dev            # http://localhost:3000/cockpit

npm run typecheck      # TypeScript
npm run lint           # ESLint
npm test               # Vitest: Fachlogik, Speicher, Verschlüsselung
npm run e2e            # Playwright: Oberfläche am Rechner und am Handy (390 px)
npm run test:db        # Migrationen und Zugriffsregeln gegen ein temporäres Postgres
npm run preview:build  # Vorschau als eine HTML-Datei für claude.ai
```

`npm run e2e` baut die App und startet sie auf Port 3210. `npm run test:db`
braucht nur die Postgres-Programme (`initdb`, `pg_ctl`, `psql`), kein Docker
und kein Supabase-Konto.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `src/lib/domain` | Fachlogik ohne React, aus dem Prototyp übernommen |
| `src/lib/crypto` | Weg B: Schlüsselablage und Verschlüsselung der Kontakte |
| `src/lib/store` | Speicher auf dem Gerät, Zeitstempel, Warteschlange, Regel für Serverantworten |
| `src/components` | Oberfläche |
| `supabase/migrations` | Datenbank-Schema mit Row Level Security |
| `supabase/tests` | Prüfung der Zugriffsregeln gegen ein echtes Postgres |
| `tests/e2e` | Playwright-Tests |
| `preview` | Vorschau-Build für claude.ai (Navigation über `#tag`, `#daten`) |

## Die sechs Fehler aus dem Briefing und wo sie geprüft werden

| Fehler | Schutz | Test |
| --- | --- | --- |
| 1. Serverantwort löscht Eingaben | `mergeRemote`: nur neuere, nicht wartende Datensätze ersetzen lokale; Fehlendes wird nie gelöscht | `merge.test.ts`, `local.test.ts`, e2e „Fehler 1 und 2“ |
| 2. Neuzeichnen schluckt Tipper | Zähler ohne Sperren, Felder behalten ihren Entwurf, solange sie fokussiert sind | e2e „zwölf schnelle Tipper“, „Feld, in dem du gerade schreibst“ |
| 3. Speicherfehler sperrt alles | Eingaben gelten weiter, Hinweis „Nicht gespeichert“, wird nachgeholt | `local.test.ts`, e2e „Fehler 3“ |
| 4. Kopfzeile fängt Tipper ab | `scroll-padding`, Tippflächen ab 44 px | e2e `handy.spec.ts` |
| 5. Neue Einstellungen fälschen die Vergangenheit | Aufgaben mit Fassungen ab Datum (`valid_from`) | `tasks.test.ts`, e2e „Fehler 5“ |
| 6. Division durch null | ohne Nenner steht „–“, nie 0 und kein Fehler | `performance.test.ts`, e2e „Fehler 6“ |

## Entscheidungen (M0)

1. **Name:** offen, Platzhalter „Cockpit“.
2. **NPL:** Weg B, Ende-zu-Ende verschlüsselt. Der Server sieht nur Chiffrat.
3. **Steuern:** offen; wird erst für die Tarife (M4) gebraucht.
4. **Daten in der EU:** Supabase in Frankfurt, Hosting in der EU, Stripe für
   Zahlungen. Keine Analyse-Dienste, keine Anfragen an Google: Schriften liegen
   lokal.
5. **Team-Funktionen:** nach dem Start (M7).

## Abweichungen vom Briefing

- **Kontakt-Passwort statt Schlüssel aus dem Login-Passwort.** Mit Magic Link
  gibt es kein Passwort, und ein Schlüssel aus dem Login-Passwort wäre für den
  Anmeldedienst ableitbar. Darum schützt ein eigenes Kontakt-Passwort den
  Datenschlüssel, dazu ein Wiederherstellungsschlüssel zum Ausdrucken. Ohne
  beides sind die Kontakte verloren, auch für uns.
- **Kontaktverlauf liegt im verschlüsselten Kontakt**, nicht in einer
  Klartext-Tabelle `contact_events`. Team-Kennzahlen (M7) kommen deshalb nur
  aus den Tageszahlen.
- **Tage vor dem ersten Eintrag zählen nicht als 0 %.** Sonst startet jedes
  neue Konto mit einer roten Woche.
- **Trends vergleichen Summen auf gleichem Stand:** am Mittwoch Montag bis
  Mittwoch gegen Montag bis Mittwoch der Vorwoche.
- **Am Handy ein Monatskalender statt der Jahresübersicht**, weil deren Felder
  zum Tippen zu klein sind.
- **Vitest 4 statt 5**, weil Vitest 5 Node 24.15 voraussetzt.

## Datenbank (Supabase)

`supabase/migrations/0001_init.sql` legt an: `profiles`, `subscriptions`,
`task_versions`, `days`, `contacts` (nur Chiffrat), `key_vault`, `goals`,
`reflections`. Für alle Tabellen gilt:

- Row Level Security: Jede Person sieht und ändert nur eigene Zeilen;
  `anon` hat keine Rechte, `subscriptions` ist für Nutzer nur lesbar.
- Abgleich: `updated_at` ist die Zeit der Änderung auf dem Gerät, der neueste
  Stand gewinnt; ältere Schreibvorgänge ändern nichts. Uhren, die vorgehen,
  werden gekappt. `received_at` setzt der Server als Lesezeiger.
- Gelöscht wird über Grabsteine (`deleted`), endgültig nur mit dem Konto.
- Der Datenschlüssel für Weg B lässt sich neu verpacken, aber nicht austauschen.

## Nächste Schritte

1. **M1:** Supabase-Projekt in Frankfurt anlegen, Migration einspielen,
   Anmeldung per E-Mail-Link einbauen. Dafür braucht es Projekt-URL und
   öffentlichen Schlüssel.
2. **M2:** NPL mit Weg B, Analytics, Ziele und Reflexion übernehmen.
3. **M3:** Abgleich über die Warteschlange, Service Worker, Tests gegen einen
   Server, der 400 bis 900 ms je Schreibvorgang braucht und 1 s nachhängt.
4. **M4 bis M6:** Tarife mit Stripe, Homepage und Rechtstexte, Start.

`AGENTS.md` erzeugt Next.js selbst; die Datei gehört ins Repository.
