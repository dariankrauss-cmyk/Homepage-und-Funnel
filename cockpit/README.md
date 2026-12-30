# Cockpit (Arbeitstitel)

Akquise messen statt schätzen: Tagesplanung mit Zählern und Ergebnissen in
deinen eigenen Begriffen, Dashboard mit Scores, Prognosen und Trends, Analyse
mit Drill-down, Berichte, Ziele mit Zielrechner, Reflexion. Dazu Tarife
(FREE, PLUS, PREMIUM), Konten, Stripe und eine Verwaltung. Der Name ist ein
Platzhalter und steht nur in `src/lib/brand.ts`.

- **[ARCHITEKTUR.md](ARCHITEKTUR.md):** Aufbau, Tarife und Freischaltung,
  Rechenregeln, Server, Datenbank, Tests.
- **[VEROEFFENTLICHUNG.md](VEROEFFENTLICHUNG.md):** alle Schritte bis zum
  Verkauf: Supabase, Stripe, Cloudflare, Rechtstexte, Testplan, Betrieb.

## Stand

| Bereich | Stand |
| --- | --- |
| Tagesplanung, Dashboard (anpassbar), Daten (Übernahme und Sicherung) | fertig, Daten auf diesem Gerät |
| Tagesplanung „Ergebnisse des Tages“ in der Reihenfolge der Leistungskette: Rückmeldungen als Zähler, Termine je Kanal, „Abschluss“ mit eigenen Begriffen (die zwei festen Felder umbenennen, bis zu vier eigene Felder anlegen, umbenennen, entfernen mit Rückgängig, mit gleichem Namen samt Werten zurückholen), Umsatz. Die Namen gelten überall: Dashboard, Analyse, Ziele, Zielrechner, Berichte, CSV. Erreichbar über „Begriffe anpassen“, „+ Eigenes Feld“, Einstellungen → Begriffe und die Befehlspalette | fertig und getestet, Daten auf diesem Gerät |
| Tagesplanung: „+ Eigenes Feld“ unter „Gesundheit“ und „Entwicklung“. Name frei wählbar, auf Wunsch mit Tagesziel (dann hochzählen statt abhaken), Vorschläge, doppelte Namen abgelehnt, Rückgängig, eine archivierte Aufgabe gleichen Namens kommt mit ihrem Verlauf zurück. Gilt ab heute und zählt ab heute zu den Tageszielen; vergangene Tage bleiben, wie sie waren. Danach eine Aufgabe wie jede andere unter „Aufgaben verwalten“. Dieselbe Tarifgrenze wie dort (FREE: 10 aktive Aufgaben) | fertig und getestet, Daten auf diesem Gerät |
| Namensliste (NPL) entfernt: keine Seite, kein Menüpunkt, kein Kürzel mehr; `/cockpit/npl` leitet dauerhaft aufs Dashboard. Gespeicherte Kontakte bleiben im Speicher und in jeder Sicherung und lassen sich unter „Daten“ als CSV mitnehmen | fertig und getestet |
| Dashboard als Widget-Raster wie auf dem Handy-Startbildschirm: „Bearbeiten“ oben rechts oder ein Widget lange drücken; verschieben (ziehen oder Pfeiltasten), drei Größen, entfernen mit Rückgängig, hinzufügen aus einer Galerie. Klein und mittel zeigen eine Kurzansicht mit Ring, Linie, Punkten oder Balken, Details erst beim Anklicken; groß die ganze Karte. „Sonstiges“ mit eigenen Feldern (Symbol, Bewertung 0 bis 10, Notiz) und eigener Überschrift. Alles sofort gespeichert, in jedem Tarif | fertig und getestet, Einstellung und Felder auf diesem Gerät |
| Informationsdesign: Kompakt- und Expertenansicht (Schalter oben, Taste E), Lagebild mit Stand, Kurs, Potenzial und „Heute tun“, Leistungskette Kontaktversuche → Rückmeldungen → Termine → Abschlüsse → Umsatz mit Engpass, Erkenntnisse mit Kennzeichnung „Beleg“ oder „Vermutung“ | fertig und getestet |
| Analyse: Quoten mit Zähler und Nenner (Terminierung, Rückmeldung, Abschluss, Zielerreichung), Verlauf mit Vorzeitraum auch für eigene Felder, Soll und Ist, Leistungsprofil, Umsatzentwicklung, Kanäle, Kanal-Erfolg, Drill-down bis zum Tag, Heatmaps | fertig |
| Scores, Rekorde, Vergleiche, Prognose, Zielrechner entlang der Leistungskette mit Hebeln und gekennzeichneten Annahmen (eigene Daten, eigene Eingabe oder Startwert) | fertig |
| Tagesbriefing, Wochen- und Monatsberichte (PDF über Drucken, CSV), Erfolge | fertig |
| Konto: persönliches Profil, nur für die Person selbst. Visitenkarte und Bereiche (Kontaktdaten, Beruf und Karriere, Zulassungen mit § 34c bis 34i GewO, Online-Profile, Ziele und Motivation, Persönliches, private Notizen), die jede Person ein- und ausblendet und sortiert; ausgeblendete Bereiche behalten ihre Angaben; Vorschlag je Vorlage; im Export und in der Sicherung | fertig und getestet, Daten auf diesem Gerät |
| Analyse und Ziele: jeder Bereich (Kennzahl, Diagramm, Prognose, Zielrechner, Reflexion, Notizen, Tabellen) lässt sich einzeln ausblenden; zurück an Ort und Stelle oder über die Liste am Seitenende, auch alle auf einmal; in jedem Tarif, bleibt nach dem Neuladen und steht in der Sicherung. Die Zielvorgaben bleiben fest; das Dashboard passt man mit seinen Widgets an | fertig und getestet, Einstellung auf diesem Gerät |
| Gestaltung: Standardfarben Schwarz #0B0D10, Gold #C5A059, Türkis #20B5A5, Weiß #F5F5F5 (Farbwelt „Signature“), 8 weitere Farbwelten und eine eigene, Hell, Dunkel, Schriftgröße, Dichte, Branding, Befehlspalette, Tastenkürzel, Einrichtung mit Vorlagen | fertig |
| Tarife FREE, PLUS, PREMIUM (TEAM, ENTERPRISE vorbereitet), Freischaltung, Grenzen, Downgrade ohne Datenverlust | fertig und getestet |
| Server (`worker/`): Konto, Stripe Checkout und Portal, Webhook, Verwaltung mit Protokoll | fertig und getestet, noch ohne Schlüssel |
| Website-Statistik (nur Admins): Besuche, Anfragequote, Verlauf, Kalender mit Monat, Jahr und Tagesdetail, Funnels mit Engpass, Quellen, Kampagnen | fertig und getestet, D1-Datenbank noch nicht angelegt (VEROEFFENTLICHUNG.md, Abschnitt „Website-Statistik“) |
| Datenbank-Schema mit Zugriffsregeln und Tarifgrenzen (Supabase) | fertig und getestet, noch nicht eingespielt |
| Auslieferung über Cloudflare Workers | eingerichtet und lokal getestet, noch nicht mit Cloudflare verbunden |
| Geräteabgleich mit Tresor-Oberfläche | offen (M3); auf der Tarifseite als „in Vorbereitung“ markiert |
| Rechtstexte, Kündigungsseite, Homepage-Anbindung | offen, siehe VEROEFFENTLICHUNG.md |

Bis zum Geräteabgleich liegen alle Daten nur im Browser (`localStorage`,
Schlüssel `cockpit-v1`). Die App sagt das selbst und bietet unter „Daten“ eine
Sicherung an. Ein Konto dient bis dahin dem Tarif, nicht den Daten.

Ohne Server-Schlüssel läuft das Cockpit als Vorabversion: alle Funktionen
frei, nichts buchbar, keine Scheinzahlung (`NEXT_PUBLIC_PLAN_SOURCE` nicht
gesetzt).

## Starten und prüfen

```bash
cd cockpit
npm install
npm run dev            # Entwicklung: http://localhost:3000/cockpit
npm start              # wie bei Cloudflare: baut und startet wrangler dev, http://localhost:8787

npm run typecheck      # TypeScript
npm run lint           # ESLint
npm test               # Vitest: Fachlogik, Speicher, Verschlüsselung, Tarife, Worker, Build-Prüfung
npm run e2e            # Playwright: Oberfläche am Rechner und am Handy (390 px)
npm run test:db        # Migrationen und Zugriffsregeln gegen ein temporäres Postgres
npm run preview:build  # Vorschau als eine HTML-Datei für claude.ai
npm run key:entitlements  # Schlüsselpaar für Freischaltungen (siehe VEROEFFENTLICHUNG.md)
```

`npm run e2e` baut die App und liefert sie mit `wrangler dev` auf Port 3210
aus, also mit denselben Weiterleitungen, Headern und 404-Regeln wie live.
Dieser Testbuild enthält den Testmodus (`NEXT_PUBLIC_DEV_TOOLS=1`), mit dem
die Tests FREE, PLUS und PREMIUM simulieren; im veröffentlichten Build fehlt
er, dafür sorgt `scripts/check-build.mjs`.
`npm run test:db` braucht nur die Postgres-Programme (`initdb`, `pg_ctl`,
`psql`), kein Docker und kein Supabase-Konto.

## Aufbau

| Ordner oder Datei | Inhalt |
| --- | --- |
| `src/lib/domain` | Fachlogik ohne React: Leistung, Quoten, Scores, Prognose, Zielrechner, Drill-down, Berichte, Website-Statistik |
| `src/lib/plans` | Tarife: Konfiguration (einzige Stelle), Freischaltungen, Token, Herkunft |
| `src/lib/design` | Farbwelten, Hell und Dunkel, Schriftgröße, Dichte, Branding |
| `src/lib/account` | Anmeldung (Supabase) und Aufrufe an den eigenen Server |
| `src/lib/crypto` | Weg B: Tresor und Verschlüsselung von Kontakten, Notizen, Rückblicken |
| `src/lib/store` | Speicher auf dem Gerät, Einstellungen, Zeitstempel, Regel für Serverantworten |
| `src/components` | Oberfläche; `plan/Gate.tsx` ist der einzige Ort für gesperrte Funktionen, `plan/TestTools.tsx` der für den Testmodus |
| `worker/` | Cloudflare Worker für `/api/*`: Konto, Stripe, Verwaltung, Website-Statistik (lesen) |
| `scripts/` | Build-Prüfung (Testmodus, Geheimnisse, Pflichtwerte), Schlüsselerzeugung |
| `supabase/migrations` | Datenbank-Schema mit Row Level Security, Tarifgrenzen, Verwaltung |
| `supabase/tests` | Prüfung der Zugriffsregeln gegen ein echtes Postgres |
| `tests/e2e` | Playwright-Tests am Rechner und am Handy |
| `wrangler.jsonc`, `public/_redirects`, `public/_headers` | Auslieferung über Cloudflare |
| `preview` | Vorschau-Build für claude.ai (Navigation über `#tag`, `#auswertung`, `#ziele`, `#daten` und weitere) |

## Die sechs Fehler aus dem Briefing und wo sie geprüft werden

| Fehler | Schutz | Test |
| --- | --- | --- |
| 1. Serverantwort löscht Eingaben | `mergeRemote`: nur neuere, nicht wartende Datensätze ersetzen lokale; Fehlendes wird nie gelöscht | `merge.test.ts`, `local.test.ts`, e2e „Fehler 1 und 2“ |
| 2. Neuzeichnen schluckt Tipper | Zähler ohne Sperren, Felder behalten ihren Entwurf, solange sie fokussiert sind | e2e „zwölf schnelle Tipper“, „Feld, in dem du gerade schreibst“ |
| 3. Speicherfehler sperrt alles | Eingaben gelten weiter, Hinweis „Nicht gespeichert“, wird nachgeholt | `local.test.ts`, e2e „Fehler 3“ |
| 4. Kopfzeile fängt Tipper ab | `scroll-padding`, Tippflächen ab 44 px auf allen Seiten | e2e `handy.spec.ts` |
| 5. Neue Einstellungen fälschen die Vergangenheit | Aufgaben mit Fassungen ab Datum (`valid_from`) | `tasks.test.ts`, e2e „Fehler 5“ |
| 6. Division durch null | ohne Nenner steht „–“, nie 0 und kein Fehler | `performance.test.ts`, e2e „Fehler 6“, `auswertung.spec.ts` |

## Entscheidungen (M0)

1. **Name:** offen, Platzhalter „Cockpit“.
2. **Kontakte, Tagesnotizen und Rückblicke:** Weg B, Ende-zu-Ende
   verschlüsselt. Der Server sieht nur Chiffrat. (Die Kontakte stammen aus
   der früheren Namensliste und werden nur noch aufbewahrt.)
3. **Steuern, Gewerbe, Datenschutz:** kommen später, wenn das Produkt steht;
   gebraucht werden sie spätestens für die Tarife (M4).
4. **Daten in der EU:** Supabase in Frankfurt, Stripe für Zahlungen. Keine
   Analyse-Dienste, keine Anfragen an Google: Schriften liegen lokal.
5. **Hosting:** Cloudflare, wie die Homepage. Das Cockpit ist ein eigener
   Worker neben ihr.
6. **Team-Funktionen:** nach dem Start (M7).

## Abweichungen vom Briefing

- **Tresor-Passwort statt Schlüssel aus dem Login-Passwort.** Das
  Login-Passwort sieht der Anmeldedienst bei jeder Anmeldung; ein Schlüssel
  daraus wäre für ihn ableitbar, und ein Zurücksetzen per E-Mail machte die
  Daten unlesbar. Darum schützt ein eigenes Tresor-Passwort den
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
- **„Analyse“ statt „Analytics“**, weil die Oberfläche ohne Anglizismen
  auskommt. Die Adresse bleibt `/cockpit/auswertung`, damit gespeicherte Links
  weiter gehen. In der unteren Leiste am Handy heißen Dashboard und
  Tagesplanung „Start“ und „Planung“, damit bei 390 px nichts abgeschnitten
  wird.
- **Jede Quote rechnet mit den Tageszahlen im gewählten Zeitraum** und nennt
  Zähler und Nenner, etwa „Mandanten: 1 aus 4 Terminen“.
- **Namensliste entfernt, Kontakte behalten.** Die Seite ist weg, die Daten
  nicht: Kontakte bleiben im Gerätespeicher und in jeder Sicherung, unter
  „Daten“ gibt es sie als CSV. Rückmeldungen kamen früher aus den
  Statuswechseln der Kontakte; jetzt sind sie ein Zähler je Tag. Eine
  einmalige Umstellung (`migrated: ["npl-responses"]`) und das Einlesen
  älterer Sicherungen (Version unter 2) übernehmen die bisherigen Tage aus dem
  Kontaktverlauf, ohne doppelt zu zählen.
- **Eigene Begriffe, feste Kennungen.** Jedes Feld unter „Abschluss“ hat eine
  feste Kennung; die Werte hängen an ihr, nicht am Namen. Umbenennen behält
  deshalb alle Zahlen. Entfernte Felder behalten ihre Werte und kommen mit
  gleichem Namen zurück. Das erste feste Feld zählt in der Leistungskette als
  Abschluss, die anderen für sich.
- **Eigene Felder unter Gesundheit und Entwicklung sind Aufgaben.** Kein
  neues Datenformat: Sie laufen über die Fassungen der Aufgaben, gelten ab
  heute und stehen damit schon in jeder Sicherung. An vergangenen Tagen gibt
  es kein „+ Eigenes Feld“, weil ein neues Feld die Quote eines vergangenen
  Tages nachträglich senken würde.
- **Allgemeine Wörter bleiben:** „Abschlüsse“, „Abschlussquote“ und „Umsatz
  je Abschluss“ stehen dort, wo ein eigener Name in Einzahl oder Mehrzahl
  passen müsste. Eigene Namen stehen vor der Zahl („Kunden: 1“), weil ihre
  Einzahl unbekannt ist.
- **Tagesnotizen und frühere Rückblicke stehen unter „Ziele“**, damit der
  Rückblick nicht aus dem Gedächtnis kommen muss.
- **Am Handy ein Monatskalender statt der Jahresübersicht**, weil deren Felder
  zum Tippen zu klein sind.
- **Diagramme zeichnen in echter Breite:** Beschriftungen sind am Handy wie am
  Rechner 11 bis 12 px groß; Soll-Ist steht am Handy über dem Balken.
- **Statische Seiten plus ein schlanker Worker:** `next build` erzeugt reine
  HTML-Dateien (`output: "export"`). Nur `/api/*` läuft durch eigenen Code im
  selben Cloudflare Worker: Konto, Stripe und Verwaltung. Freischaltungen
  entscheidet der Server und signiert sie; der Browser prüft nur die
  Signatur, die Datenbank prüft Grenzen zusätzlich selbst.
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
- `/cockpit/tag` liefert `cockpit/tag.html`, ein `/` am Ende wird
  weitergeleitet, unbekannte Adressen bekommen die deutsche 404-Seite.
- `/cockpit/npl` (frühere Namensliste) leitet dauerhaft (301) aufs Dashboard.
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

1. **Veröffentlichen:** Supabase, Schlüssel, Stripe im Testmodus, Cloudflare,
   Rechtstexte, Testplan, live schalten. Alles Schritt für Schritt in
   [VEROEFFENTLICHUNG.md](VEROEFFENTLICHUNG.md).
2. **M3:** Geräteabgleich über die Warteschlange (Kontakte, Notizen und
   Rückblicke verschlüsselt) mit Tresor-Oberfläche, Service Worker, Tests
   gegen einen Server, der 400 bis 900 ms je Schreibvorgang braucht, 1 s
   nachhängt und leer startet. Danach `soon: true` bei `cloud.sync` entfernen.
3. **M7:** Team-Funktionen; Schema, Tarif TEAM und Rechte sind vorbereitet.

`AGENTS.md` erzeugt Next.js selbst; die Datei gehört ins Repository.
