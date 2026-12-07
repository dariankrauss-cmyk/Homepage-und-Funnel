# Cockpit (Arbeitstitel)

Akquise messen statt schätzen: Tagesplanung mit Zählern, Dashboard mit
Quoten und Trends, Namensliste (NPL), Auswertung, Ziele und Reflexion. Später
Anmeldung, Abgleich zwischen Geräten und Tarife. Der Name ist ein Platzhalter
und steht nur in `src/lib/brand.ts`.

## Stand

| Bereich | Stand |
| --- | --- |
| Tagesplanung, Dashboard, Daten (Übernahme und Sicherung) | fertig, nur auf diesem Gerät |
| Namensliste (NPL): Tabelle, Kanban, Schnellerfassung, Import, Vorschläge für heute | fertig, nur auf diesem Gerät |
| Auswertung: Quoten mit Zähler und Nenner, Kanäle, Trichter, Verlauf | fertig |
| Ziele, Fortschritt, Wochen- und Monatsrückblick, Tagesnotizen | fertig, nur auf diesem Gerät |
| Fachlogik aus dem Prototyp (Aufgaben, Performance, Quoten, Kontakte, Importe) | portiert und getestet |
| Tresor (Weg B) für Kontakte, Tagesnotizen und Rückblicke | Verschlüsselung und Schema fertig; Oberfläche kommt mit dem Abgleich (M1/M3) |
| Datenbank-Schema mit Zugriffsregeln (Supabase) | fertig und getestet, noch nicht eingespielt |
| Auslieferung über Cloudflare Workers | eingerichtet und lokal getestet, noch nicht mit Cloudflare verbunden |
| Anmeldung, Abgleich, Offline-Betrieb | offen (M1/M3) |
| Tarife, Homepage, Rechtstexte | offen (M4/M5) |

Bis zur Anmeldung liegen alle Daten nur im Browser (`localStorage`,
Schlüssel `cockpit-v1`). Die App sagt das selbst und bietet unter „Daten“ eine
Sicherung an.

## Starten und prüfen

```bash
cd cockpit
npm install
npm run dev            # Entwicklung: http://localhost:3000/cockpit
npm start              # wie bei Cloudflare: baut und startet wrangler dev, http://localhost:8787

npm run typecheck      # TypeScript
npm run lint           # ESLint
npm test               # Vitest: Fachlogik, Speicher, Verschlüsselung
npm run e2e            # Playwright: Oberfläche am Rechner und am Handy (390 px)
npm run test:db        # Migrationen und Zugriffsregeln gegen ein temporäres Postgres
npm run preview:build  # Vorschau als eine HTML-Datei für claude.ai
```

`npm run e2e` baut die App und liefert sie mit `wrangler dev` auf Port 3210
aus, also mit denselben Weiterleitungen, Headern und 404-Regeln wie live.
`npm run test:db` braucht nur die Postgres-Programme (`initdb`, `pg_ctl`,
`psql`), kein Docker und kein Supabase-Konto.

## Aufbau

| Ordner oder Datei | Inhalt |
| --- | --- |
| `src/lib/domain` | Fachlogik ohne React, aus dem Prototyp übernommen |
| `src/lib/crypto` | Weg B: Tresor und Verschlüsselung von Kontakten, Notizen, Rückblicken |
| `src/lib/store` | Speicher auf dem Gerät, Zeitstempel, Warteschlange, Regel für Serverantworten |
| `src/components` | Oberfläche |
| `supabase/migrations` | Datenbank-Schema mit Row Level Security |
| `supabase/tests` | Prüfung der Zugriffsregeln gegen ein echtes Postgres |
| `tests/e2e` | Playwright-Tests |
| `wrangler.jsonc`, `public/_redirects`, `public/_headers` | Auslieferung über Cloudflare |
| `preview` | Vorschau-Build für claude.ai (Navigation über `#tag`, `#npl`, `#auswertung`, `#ziele`, `#daten`) |

## Die sechs Fehler aus dem Briefing und wo sie geprüft werden

| Fehler | Schutz | Test |
| --- | --- | --- |
| 1. Serverantwort löscht Eingaben | `mergeRemote`: nur neuere, nicht wartende Datensätze ersetzen lokale; Fehlendes wird nie gelöscht | `merge.test.ts`, `local.test.ts`, e2e „Fehler 1 und 2“, auch im Kontakt |
| 2. Neuzeichnen schluckt Tipper | Zähler ohne Sperren, Felder behalten ihren Entwurf, solange sie fokussiert sind | e2e „zwölf schnelle Tipper“, „Feld, in dem du gerade schreibst“ |
| 3. Speicherfehler sperrt alles | Eingaben gelten weiter, Hinweis „Nicht gespeichert“, wird nachgeholt | `local.test.ts`, e2e „Fehler 3“ |
| 4. Kopfzeile fängt Tipper ab | `scroll-padding`, Tippflächen ab 44 px auf allen sechs Seiten | e2e `handy.spec.ts`, `npl.spec.ts` |
| 5. Neue Einstellungen fälschen die Vergangenheit | Aufgaben mit Fassungen ab Datum (`valid_from`) | `tasks.test.ts`, e2e „Fehler 5“ |
| 6. Division durch null | ohne Nenner steht „–“, nie 0 und kein Fehler | `performance.test.ts`, e2e „Fehler 6“, `auswertung.spec.ts` |

## Entscheidungen (M0)

1. **Name:** offen, Platzhalter „Cockpit“.
2. **NPL:** Weg B, Ende-zu-Ende verschlüsselt. Der Server sieht nur Chiffrat.
   Dasselbe gilt für Tagesnotizen und Rückblicke.
3. **Steuern, Gewerbe, Datenschutz:** kommen später, wenn das Produkt steht;
   gebraucht werden sie spätestens für die Tarife (M4).
4. **Daten in der EU:** Supabase in Frankfurt, Stripe für Zahlungen. Keine
   Analyse-Dienste, keine Anfragen an Google: Schriften liegen lokal.
5. **Hosting:** Cloudflare, wie die Homepage. Das Cockpit ist ein eigener
   Worker neben ihr.
6. **Team-Funktionen:** nach dem Start (M7).

## Abweichungen vom Briefing

- **Tresor-Passwort statt Schlüssel aus dem Login-Passwort.** Mit Magic Link
  gibt es kein Passwort, und ein Schlüssel aus dem Login-Passwort wäre für den
  Anmeldedienst ableitbar. Darum schützt ein eigenes Tresor-Passwort den
  Datenschlüssel, dazu ein Wiederherstellungsschlüssel zum Ausdrucken. Ohne
  beides sind Kontakte, Notizen und Rückblicke verloren, auch für uns.
- **Verschlüsselt wird, was das Gerät verlässt.** Auf dem Gerät liegen die
  Daten lesbar im Browser, sonst könnte die App sie nicht anzeigen. Geplant:
  Den Tresor einmal je Gerät entsperren; der Schlüssel liegt dann nicht
  exportierbar in IndexedDB. Zahlen (Zähler, Termine, Umsatz, Ziele) bleiben
  auf dem Server lesbar, damit Auswertungen und später Team-Kennzahlen gehen.
- **Kontaktverlauf liegt im verschlüsselten Kontakt**, nicht in einer
  Klartext-Tabelle `contact_events`. Team-Kennzahlen (M7) kommen deshalb nur
  aus den Tageszahlen.
- **Tage vor dem ersten Eintrag zählen nicht als 0 %.** Sonst startet jedes
  neue Konto mit einer roten Woche. Auch die Monatstabelle zeigt dort „–“.
- **Ohne Daten steht „–“ statt 0**, überall, wo eine Null eine Leistung
  vortäuschen würde: Quoten ohne Nenner, Tagesziele ohne Arbeitstag.
- **Trends vergleichen Summen auf gleichem Stand:** am Mittwoch Montag bis
  Mittwoch gegen Montag bis Mittwoch der Vorwoche.
- **„Auswertung“ statt „Analytics“**, weil die Oberfläche ohne Anglizismen
  auskommt. In der unteren Leiste am Handy heißen Tagesplanung und Auswertung
  „Planung“ und „Analyse“, damit bei 390 px nichts abgeschnitten wird.
- **Jede Quote sagt, worauf sie sich bezieht:** „Zeitraum“ (Tageszahlen im
  gewählten Zeitraum) oder „Gesamtbestand“ (alle Kontakte der NPL).
- **Lange Listen in Seiten:** Die NPL-Tabelle zeigt 100 Kontakte und auf
  Wunsch weitere, Kanban 40 je Spalte. So bleibt die Seite auch mit tausenden
  Kontakten flüssig.
- **Löschen nur im Kontakt, mit Rückfrage**, nicht per Knopf in jeder Zeile.
- **Tagesnotizen und frühere Rückblicke stehen unter „Ziele“**, damit der
  Rückblick nicht aus dem Gedächtnis kommen muss.
- **Am Handy ein Monatskalender statt der Jahresübersicht**, weil deren Felder
  zum Tippen zu klein sind.
- **Diagramme zeichnen in echter Breite:** Beschriftungen sind am Handy wie am
  Rechner 11 bis 12 px groß; Soll-Ist steht am Handy über dem Balken.
- **Statische Seiten statt Server:** `next build` erzeugt reine HTML-Dateien
  (`output: "export"`), es gibt keinen eigenen Server-Code. Anmeldung und
  Abgleich laufen später direkt vom Browser zu Supabase, geschützt durch Row
  Level Security. Was einen Server braucht (Stripe-Webhooks in M4), kommt als
  eigener Worker oder Supabase Edge Function dazu.
- **Vitest 4 statt 5**, weil Vitest 5 Node 24.15 voraussetzt.
- **wrangler 4.171.1 im Cockpit** (Homepage: 4.153.0): Ältere Versionen
  bringen eine bekannte Lücke im lokalen Entwicklungsserver mit.

## Datenbank (Supabase)

`supabase/migrations/0001_init.sql` legt an: `profiles`, `subscriptions`,
`task_versions`, `days`, `contacts`, `key_vault`, `goals`, `reflections`.
Für alle Tabellen gilt:

- Row Level Security: Jede Person sieht und ändert nur eigene Zeilen;
  `anon` hat keine Rechte, `subscriptions` ist für Nutzer nur lesbar.
- Nur Chiffrat: Kontakte (`contacts`), die Tagesnotiz (`days.note_key_id`,
  `note_iv`, `note_ct`) und Rückblicke (`reflections`). Verschlüsselt wird im
  Browser; die Datenbank nimmt dort nur Base64 mit Schlüssel-Kennung und IV
  an, normaler Text mit Leer- oder Sonderzeichen scheitert schon an der
  Prüfung. Jedes Chiffrat ist an Person und Datensatz gebunden (Kontakt, Tag
  oder Zeitraum), der Server kann es also nicht unbemerkt vertauschen.
- Abgleich: `updated_at` ist die Zeit der Änderung auf dem Gerät, der neueste
  Stand gewinnt; ältere Schreibvorgänge ändern nichts. Uhren, die vorgehen,
  werden gekappt. `received_at` setzt der Server als Lesezeiger.
- Gelöscht wird über Grabsteine (`deleted`), endgültig nur mit dem Konto.
- Zeiträume werden geprüft: Ziele für `2026-12` oder `2026`, Rückblicke für
  `2026-W49` oder `M2026-12`.
- Der Datenschlüssel des Tresors lässt sich neu verpacken, aber nicht
  austauschen.

## Auslieferung über Cloudflare

`next build` legt reine statische Seiten in `out/` ab. Ein eigener Worker
„cockpit“ liefert sie aus (`wrangler.jsonc`), getrennt von der Homepage im
Hauptordner.

- `public/_redirects`: `/` führt ins Cockpit, bis die Homepage (M5) steht.
- `public/_headers`: Content-Security-Policy (nur eigene Dateien und
  Supabase), weitere Sicherheits-Header, `/_next/static/*` dauerhaft im Cache.
- `/cockpit/npl` liefert `cockpit/npl.html`, ein `/` am Ende wird
  weitergeleitet, unbekannte Adressen bekommen die deutsche 404-Seite.
- Geprüft in `tests/e2e/auslieferung.spec.ts`, gegen `wrangler dev`.

Einmal verbinden, im Cloudflare-Dashboard:

1. **Workers & Pages** → **Create application** → **GitHub** → dieses
   Repository wählen.
2. Name des Workers: `cockpit`. Er muss zu `name` in `wrangler.jsonc` passen,
   sonst schlägt der Build fehl.
3. **Root directory:** `cockpit`
4. **Build command:** `npm ci` (installiert die Pakete)
5. **Deploy command:** `npx wrangler deploy` (baut selbst, siehe
   `build.command` in `wrangler.jsonc`, und lädt hoch)
6. **Save and Deploy.** Danach läuft das Cockpit unter
   `https://cockpit.<deine-subdomain>.workers.dev`; eine eigene Domain lässt
   sich beim Worker unter Settings → Domains & Routes eintragen.
7. Empfohlen, unter **Settings → Build → Build watch paths**: beim Cockpit nur
   `cockpit/*` einschließen, bei der Homepage `cockpit/*` ausschließen. Sonst
   baut jeder Push beide.

Cloudflare baut den Branch `main`. Solange das Cockpit nur im Arbeits-Branch
liegt, gibt es dort noch keinen Ordner `cockpit/`: entweder den Branch per
Pull Request nach `main` übernehmen oder beim Worker unter **Settings → Build
→ Branch control** den Arbeits-Branch wählen.

Sobald die Supabase-Adresse feststeht, in `public/_headers` statt
`*.supabase.co` genau diese Adresse eintragen.

## Nächste Schritte

1. **M1:** Supabase-Projekt in Frankfurt anlegen, Migration einspielen,
   Anmeldung per E-Mail-Link einbauen, dazu die Tresor-Oberfläche:
   Tresor-Passwort anlegen, Wiederherstellungsschlüssel zeigen, einmal je
   Gerät entsperren. Dafür braucht es Projekt-URL und öffentlichen Schlüssel.
2. **Cloudflare:** Worker „cockpit“ mit dem Repository verbinden (siehe oben).
3. **M3:** Abgleich über die Warteschlange (Kontakte, Notizen und Rückblicke
   verschlüsselt), Service Worker, Tests gegen einen Server, der 400 bis
   900 ms je Schreibvorgang braucht, 1 s nachhängt und leer startet.
4. **M4 bis M6:** Tarife mit Stripe im Testmodus, Homepage und Rechtstexte,
   Start.

`AGENTS.md` erzeugt Next.js selbst; die Datei gehört ins Repository.
