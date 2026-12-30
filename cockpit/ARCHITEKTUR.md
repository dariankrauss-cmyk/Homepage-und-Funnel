# Architektur

Technischer Überblick über das Cockpit: Schichten, Datenfluss, Tarife und
Freischaltung, Rechenregeln, Server und Tests. Was vor dem Verkaufsstart noch
zu tun ist, steht in [VEROEFFENTLICHUNG.md](VEROEFFENTLICHUNG.md).

## Grundsätze

1. **Das Gerät ist die Quelle.** Jede Eingabe gilt sofort und wird lokal
   gespeichert. Ein Server darf Eingaben nie überschreiben, die neuer sind
   oder noch auf den Abgleich warten (Briefing-Fehler 1).
2. **Rechnen ohne React.** Fachlogik liegt in `src/lib/domain` als reine
   Funktionen mit Tests. Komponenten zeigen nur an.
3. **Jede Zahl nennt ihre Grundlage.** Zähler, Nenner, Zeitraum und Formel
   stehen bei der Zahl. Ohne Grundlage steht „–“, nie eine erfundene Null.
4. **Tarife an einer Stelle.** `src/lib/plans/config.ts` legt fest, was
   welcher Tarif kann. Komponenten fragen nur nach Funktionen und Grenzen.
5. **Freischalten entscheidet der Server.** Der Browser zeigt an, was ein vom
   Server signierter Nachweis erlaubt. Grenzen erzwingt die Datenbank.

## Schichten und Ordner

| Schicht | Ordner | Inhalt |
| --- | --- | --- |
| Fachlogik | `src/lib/domain` | Aufgaben mit Fassungen, eigene Felder unter Gesundheit und Entwicklung (`own-tasks.ts`), Tagesleistung, Quoten, Leistungskette, eigene Begriffe für Abschlüsse (`closing.ts`), Kontakte der früheren Namensliste (nur Aufbewahrung und CSV), Scores, Prognose, Zielrechner, Analyse (`analysis.ts`: Verlauf, Soll und Ist, Leistungsprofil, Umsatzentwicklung), Drill-down, Berichte, Vorlagen, Erfolge |
| Dashboard | `src/lib/dashboard` | Widget-Katalog, Größen, Anordnung und lückenloses Raster (`tiles.ts`), Kurzansichten der Widgets (`glance.ts`) |
| Tarife | `src/lib/plans` | `config.ts` (Tarife, Funktionen, Grenzen, Preise), `entitlements.ts` (`getEntitlements`, `hasFeature`, `getPlanLimit`, `canCreateResource`, `getUpgradePlan`, `limitState`), `history.ts` (Verlaufsgrenze), `client.ts` (Freischaltung im Browser), `token.ts` (Signatur) |
| Speicher | `src/lib/store` | Gerätespeicher `cockpit-v1`, Zeitstempel je Datensatz, Warteschlange, Einstellungen (`prefs`, `look`, `brand`) |
| Darstellung | `src/lib/design` | Farbwelten, eigene Akzentfarbe, Hell/Dunkel/System, Schriftgröße, Dichte, Branding |
| Konto | `src/lib/account` | Anmeldung (Supabase Auth), Aufrufe an `/api` |
| Verschlüsselung | `src/lib/crypto` | Tresor (Weg B) für Kontakte, Notizen, Rückblicke |
| Oberfläche | `src/components` | Seiten (`pages/`), Gating-Bausteine (`plan/Gate.tsx`), Testmodus (`plan/TestTools.tsx`), Zielrechner und Prognose (`goals/`), Leistungsprofil (`analysis/`), Einstellungen (`settings/`), Diagramme (`charts.tsx`, mit Maus, Finger und Pfeiltasten bedienbar), Befehlspalette, Einrichtung |
| Routen | `src/app/cockpit/*` | je Seite eine dünne `page.tsx`, statisch exportiert |
| Server | `worker/` | Cloudflare Worker für `/api/*`: Konto, Stripe, Verwaltung |
| Datenbank | `supabase/migrations` | Schema, Row Level Security, Tarifgrenzen als Trigger, Verwaltungsfunktionen |

Komponenten importieren Fachlogik, nie umgekehrt. `worker/` importiert
`src/lib/plans` (gleiche Tarifregeln wie der Browser), aber nichts aus der
Oberfläche.

## Auslieferung

`next build` erzeugt statische Seiten in `out/` (`output: "export"`). Ein
Cloudflare Worker liefert sie aus; nur `/api/*` läuft durch eigenen Code
(`assets.run_worker_first` in `wrangler.jsonc`). Header und
Content-Security-Policy stehen in `public/_headers`.

`scripts/check-build.mjs` läuft nach jedem `npm run build`, also auch bei
Cloudflare vor dem Veröffentlichen, und bricht ab, wenn

- eine Spur des Testmodus (simulierter Tarif) im Build steckt, also sein
  Speicherschlüssel oder das Wort „Testmodus“, ohne dass
  `NEXT_PUBLIC_DEV_TOOLS=1` gesetzt ist, oder diese Variable in einem Build
  zum Veröffentlichen gesetzt ist (`NEXT_PUBLIC_PLAN_SOURCE=server` oder
  Cloudflare-Build mit `WORKERS_CI`);
- ein Geheimnis im Browser-Code steht: Stripe-Schlüssel (`sk_…`, `rk_…`),
  Webhook-Secret (`whsec_…`), Supabase `sb_secret_…` oder ein JWT mit der
  Rolle `service_role`, ein privater Signaturschlüssel (JWK mit `d`);
- mit `NEXT_PUBLIC_PLAN_SOURCE=server` ein öffentlicher Wert fehlt
  (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY`, `NEXT_PUBLIC_LEGAL_BASE`), der
  Freischaltungs-Schlüssel kein öffentlicher ES256-Schlüssel ist oder die
  Rechtstexte nicht unter https liegen.

Die Prüfung hat eigene Tests (`scripts/check-build.test.ts`).

### Rechtstexte

`src/lib/legal.ts` baut aus `NEXT_PUBLIC_LEGAL_BASE` die Links zu Impressum,
Datenschutz, AGB, Widerruf und „Verträge hier kündigen“ (§ 312k BGB). Die
Texte selbst liegen auf der Homepage, nicht im Cockpit. `LegalLinks` zeigt
sie in der Seitenleiste, im Menü „Mehr“ am Handy und auf der Tarifseite; die
Kontoanlage verlinkt AGB und Datenschutz. Ohne https-Adresse erscheinen keine
Links (Vorabversion, Vorschau), und ein Build mit Tarifen vom Server bricht
ab.

## Gestaltung

- **Design-Tokens** als CSS-Variablen in `src/app/globals.css`: Flächen
  (`--surface`, `--sf2`, `--sf3`), Text (`--ink`, `--ink2`, `--muted`,
  `--faint`), Akzente (`--teal`, `--gold`), Status (`--good`, `--warn`,
  `--crit` je mit `-soft`), Diagrammreihen (`--s1` …, `--f1` … `--f5`),
  Radius, Schatten, Bewegung (`--ease`), Schriftgröße (`--fs`) und Dichte
  (`--d`).
- **Farbwelten** in `src/lib/design/themes.ts`: Signature, Obsidian,
  Executive, Emerald, Arctic, Royal, Crimson, Champagne, Minimal, dazu eine
  eigene Akzentfarbe. Jede setzt alle Tokens für hell und dunkel; Kontraste
  werden in `themes.test.ts` und `color.test.ts` geprüft.
- Ein kleines Skript im `<head>` (`look-script.ts`) setzt Farbwelt und Modus
  vor dem ersten Zeichnen, damit nichts aufblitzt.
- Bewegung nur, wenn das Gerät sie nicht abbestellt hat
  (`prefers-reduced-motion`).

## Dashboard: Widgets

- **Modell** (`src/lib/dashboard/tiles.ts`): Katalog `TILES` mit Name,
  Beschreibung, Funktion für den Tarif, Ebene (1 Lage, 2 Zusammenhänge,
  3 Details der Expertenansicht), Standardgröße und Symbol. Gespeichert wird
  je Widget `{ id, hidden, size?, pinned? }` in `prefs.tiles`; die Reihenfolge
  der Liste ist die Anordnung. `normalizeTiles` übernimmt ältere Stände,
  verwirft Unbekanntes und hängt neue Widgets hinten an.
- **Raster:** vier Spalten am Rechner, zwei bis 1080 px Breite. Klein belegt
  eine Spalte, mittel zwei, groß die ganze Breite. `widgetSpans` streckt das
  letzte Widget einer Reihe, damit keine Lücke bleibt.
- **Kurzansicht:** klein und mittel zeigen, was `src/lib/dashboard/glance.ts`
  liefert (reine Funktionen mit Tests): einen Wert mit Ring, Linie, Punkten
  oder Balken, wenige Worte und einen Ton (gut, im Plan, Achtung, kritisch).
  Gerechnet wird mit denselben Funktionen wie in den Karten; fehlt eine
  Grundlage, steht „–“. Ein Klick öffnet die ganze Karte als Dialog; groß
  zeigt sie an ihrem Platz.
- **Bearbeiten** (`src/components/dashboard/Board.tsx`): Schalter oben rechts,
  ein Widget lange drücken (500 ms), oder „Dashboard bearbeiten“ aus
  Schnellzugriff und Einstellungen (`src/lib/store/dashboard-edit.ts`).
  Verschieben per Ziehen (Maus sofort, Finger nach kurzem Halten) oder mit
  den Pfeiltasten am Griff; Größe mit − und +; entfernen mit Rückgängig;
  die Galerie bietet an, was nicht zu sehen ist, Gesperrtes mit Tarif-Schild
  und Link statt Pop-up. Ein hinzugefügtes Widget der Expertenansicht ist
  angeheftet (`pinned`) und steht auch in der Kompaktansicht. Jede Änderung
  geht sofort in die Einstellungen; Escape beendet den Modus.
- **Sonstiges** (`src/lib/domain/misc.ts`, `src/components/dashboard/Misc.tsx`):
  Datensatz `misc` mit eigener Überschrift und bis zu 24 Feldern
  (Überschrift, eines von 12 Symbolen, Bewertung 0 bis 10 oder keine, Notiz
  bis 1000 Zeichen). Die Felder gehören zu den Daten, nicht zu den
  Einstellungen: Sie stehen in Sicherung und Export, und eine eingelesene
  Sicherung ergänzt sie Feld für Feld.
- **Tarif:** `dashboard.customize` gehört zu FREE. Welche Widgets erscheinen,
  folgt aus `TILES[id].feature` und `hasFeature`; nach einem Downgrade
  bleiben Anordnung und Größen gespeichert, gesperrte Widgets ruhen und
  kommen mit dem Tarif zurück.

## Tarife und Freischaltung

### Konfiguration

`src/lib/plans/config.ts` ist die einzige Quelle für Tarife:

| Tarif | Preis Monat / Jahr | Aufgaben | Kontakte | Verlauf | Farbwelten |
| --- | --- | --- | --- | --- | --- |
| FREE | 0 € | 10 | 30 | 30 Tage | 2 |
| PLUS | 14,90 € / 149 € | 25 | 500 | 365 Tage | 9 |
| PREMIUM | 29,90 € / 299 € | unbegrenzt | unbegrenzt | unbegrenzt | alle + eigene |
| TEAM, ENTERPRISE | vorbereitet, nicht buchbar | | | | |

Funktionen erben vom kleineren Tarif. Dieselben Grenzen stehen in der Tabelle
`plan_limits` (Migration `0002_saas.sql`); ein Test prüft, dass beide
übereinstimmen.

Die Kontaktgrenze stammt aus der früheren Namensliste. Die Oberfläche legt
keine Kontakte mehr an und zeigt die Grenze nicht mehr an; in der Datenbank
gilt sie weiter für neue Zeilen in `contacts`. Vor dem Geräteabgleich (M3) ist
zu entscheiden, ob sie wegfällt: Sonst ließe sich ein Bestand über der Grenze
nicht hochladen.

- `RECOMMENDED_PLAN` legt fest, welcher Tarif auf der Tarifseite
  hervorgehoben ist; `SELLABLE` sind die buchbaren Tarife in Reihenfolge.
- Funktionen mit `soon: true` (`isSoon`, derzeit nur `cloud.sync`) sind
  angekündigt, aber noch nicht gebaut. Die Tarifseite zeigt sie als
  „in Vorbereitung“ beziehungsweise „folgt“, und beim Wechsel auf einen
  kleineren Tarif stehen sie nicht in der Liste dessen, was wegfällt. Erst
  wenn die Funktion fertig ist, fällt das Kennzeichen weg.

### Ablauf

1. Stripe meldet Abo-Änderungen per Webhook an den Worker. Der Worker prüft
   die Signatur, holt das Abo frisch von Stripe und schreibt es in
   `subscriptions`.
2. `GET /api/me` rechnet daraus die Freischaltungen (`getEntitlements`, plus
   Freischaltungen von Hand, Feature-Flags, Wartung) und signiert sie als
   ES256-Token (3 Tage gültig).
3. Der Browser prüft die Signatur mit dem öffentlichen Schlüssel
   (`NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY`) und holt nach zwölf Stunden einen
   neuen. Ein veränderter Token wird verworfen; es gilt dann FREE.
4. Unabhängig vom Browser verhindert die Datenbank Neuanlagen über der
   Grenze: Trigger auf `contacts` und `task_versions` rechnen mit
   `private.effective_plan`, das dieselben Regeln wie `getEntitlements` hat.

Regeln für den Abo-Status: `past_due` behält den Tarif 7 Tage, gekündigte Abos
gelten bis zum Ende der bezahlten Zeit, `unpaid` und abgelaufene fallen auf
FREE.

### Gating in der Oberfläche

Nur über die Bausteine in `src/components/plan/Gate.tsx`:

- `useFeature(f)` und `useLimit(resource, usage)`
- `<Locked feature="…">` zeigt den Inhalt oder eine ruhige Erklärung mit
  „Beispielansicht“ (erfundene Daten, so beschriftet) und dem Weg zur
  Tarifseite. Keine Pop-ups, keine Sperrbildschirme.
- `<LimitMeter>` zeigt Bestand gegen Grenze mit einem Satz Erklärung.
- `<PlanTag feature="…">` zeigt am Abschnitt, ab welchem Tarif er enthalten
  ist, aus der Konfiguration gerechnet (`getUpgradePlan`).
- `upgradeHref(feature, plan)` baut den Link zur Tarifseite.

Welcher Tarif nötig ist, steht nie als Text in einer Komponente:
`getUpgradePlan(feature)` liefert den kleinsten Tarif mit der Funktion,
`limitState(…).upgrade` den kleinsten mit höherer Grenze, und
`paletteUpgrade(id)` (`src/lib/design/access.ts`) den kleinsten, dessen
Farbwelt-Grenze eine bestimmte Farbwelt einschließt. Ändern sich Tarife in
`config.ts`, folgen alle Hinweise, Links und Schilder.

**Downgrade:** Daten werden nie gelöscht. Über der Grenze bleibt alles
sichtbar und bearbeitbar; nur Neuanlagen ruhen, bis der Bestand unter der
Grenze liegt oder der Tarif steigt. Ältere Tage über der Verlaufsgrenze
bleiben gespeichert und erscheinen nach einem Upgrade sofort wieder.

### Herkunft der Freischaltung (`src/lib/plans/client.ts`)

| `NEXT_PUBLIC_PLAN_SOURCE` | Verhalten |
| --- | --- |
| nicht gesetzt (`beta`) | Vorabversion: alles frei, deutlich so beschriftet, nichts wird abgebucht |
| `server` | signierter Token vom Worker; ohne gültigen Token gilt FREE |

Der **Testmodus** (`NEXT_PUBLIC_DEV_TOOLS=1` oder Entwicklung) simuliert einen
Tarif im Browser, mit Banner. Er schaltet nichts auf dem Server frei und ist
im veröffentlichten Build nicht enthalten, auch nicht als toter Code:

- Seine Oberfläche (Einstellungen, Banner, Sofortwechsel auf der
  Tarifseite) liegt ganz in `src/components/plan/TestTools.tsx`, der
  Speicher in `src/lib/plans/client.ts`. Beide berechnen den Schalter aus
  `process.env` in der eigenen Datei, weil Next nur solche Ausdrücke beim
  Bauen einsetzt, keine importierten Werte.
- `next.config.ts` setzt `NEXT_PUBLIC_DEV_TOOLS` immer fest ein, auch leer.
  Eine ungesetzte Variable bliebe sonst als Abfrage zur Laufzeit stehen, und
  der Code fiele nicht weg.
- `check-build.mjs` bricht ab, sobald eine Spur im Build steht.

## Rechenregeln (Auswahl)

Alle Formeln stehen auch in der Oberfläche bei der jeweiligen Zahl.

| Kennzahl | Rechnung | Ohne Daten |
| --- | --- | --- |
| Tagesleistung | gewichtetes Mittel der Erfüllung je Aufgabe (Zähler ÷ Tagessoll, höchstens 100 %) mit der Aufgabenfassung, die an dem Tag galt | „–“ an Ruhetagen und vor dem ersten Eintrag |
| Business-Score | 28 Tage: Erfüllung der Business-Aufgaben, mit Monatszielen je zur Hälfte Aktivität und Ergebnis | ab 3 gezählten Tagen |
| Personal-Score | 28 Tage: Erfüllung der persönlichen Aufgaben | ab 3 Tagen |
| Disziplin-Index | Anteil der Tage mit mindestens 80 % Tagesziel | ab 3 Tagen |
| Konsistenz-Index | 100 minus doppelte Standardabweichung der Tagesleistung | ab 5 Tagen |
| Performance-Score | Business 40 %, Personal 25 %, Disziplin 20 %, Konsistenz 15 %; fehlende Teile werden ausgelassen und die übrigen Gewichte hochgerechnet | wie Business |
| Prognose | bisheriges Monatsergebnis ÷ vergangene Tage × Tage im Monat; Zieltag = Ziel ÷ Tagesrate | nur für gesetzte Monatsziele |
| Nötig pro Tag | offener Rest ÷ restliche Tage des Monats nach heute (am Monatsletzten der ganze Rest); angezeigt auf eine Nachkommastelle **aufgerundet** (Umsatz auf ganze Euro), damit das angezeigte Tempo wirklich reicht (`fmtPerDay`) | nur für gesetzte Monatsziele |
| Leistungskette | Kontaktversuche → Rückmeldungen → Termine → Abschlüsse (erstes festes Feld unter „Abschluss“) → Umsatz; über Rückmeldungen nur, wenn im Zeitraum nicht weniger Rückmeldungen als Termine gezählt sind und in den 90 Tagen davor mindestens 5 (auch dort nicht weniger als Termine), sonst Termine direkt aus den Kontaktversuchen, mit Hinweis | ungezählte Rückmeldungen: „–“ und „nicht erfasst“ |
| Rückmeldequote | gezählte Rückmeldungen ÷ Kontaktversuche im Zeitraum | „–“, solange keine Rückmeldungen gezählt sind |
| Abschlussquote | erstes festes Abschlussfeld ÷ Termine im Zeitraum, höchstens 100 % | „–“ ohne Termine |
| Zielrechner | Umsatzziel ÷ Umsatz je Abschluss = Abschlüsse; ÷ Abschlussquote = Termine; ÷ Terminquote = Kontaktversuche, oder über Rückmeldungen: ÷ Terminquote je Rückmeldung = Rückmeldungen, ÷ Rückmeldequote = Kontaktversuche; je Schritt aufgerundet; ÷ Arbeitstage | Startwerte, als solche markiert |
| Verlauf | Kennzahl je Tag; gestrichelt der Vorzeitraum Tag für Tag an gleicher Stelle (3. Tag gegen 3. Tag); oben die Summe bis heute gegen den Vorzeitraum bis zum gleichen Tag, bei der Tagesleistung der Durchschnitt der Arbeitstage | leer für künftige Tage und vor dem ersten Eintrag |
| Soll und Ist | Ist = Summe der Zähler bis heute; Soll = Tagessoll der am Tag gültigen Fassung über vergangene Arbeitstage ab dem ersten Eintrag; Ruhetage zählen nicht | Hinweis ohne Aufgaben |
| Leistungsprofil | je Kategorie die Erfüllung wie die Tagesleistung, nur mit ihren Aufgaben; Output = je Monatsziel Ist ÷ anteiliges Soll (Ziel ÷ Tage im Monat je Tag ab dem ersten Eintrag), höchstens 100 %, gemittelt | Bereich fehlt ohne Aufgaben oder Ziele; Netz ab 3 Bereichen |
| Umsatzentwicklung | Umsatz je Kalendermonat, 12 Monate, laufender Monat bis heute; seit Jahresbeginn gegen das Vorjahr bis zum gleichen Tag; Jahresziel = Summe der Umsatz-Monatsziele des Jahres; Durchschnitt nur aus vollen Monaten; Umsatz je Abschluss = Umsatz ÷ Abschlüsse im ersten festen Feld | Monate vor dem ersten Eintrag oder der Verlaufsgrenze leer; fehlendes Vorjahr mit Grund |
| Kanal-Erfolg | Termine ÷ Kontaktversuche × 100 je Kanal, letzte 90 Tage | ab 10 Versuchen je Kanal |

**Annahmen im Zielrechner** haben eine Herkunft: „aus deinen Daten“ (mit
Grundlage, etwa „Mandanten: 12 aus 24 Terminen (90 Tage)“), „Startwert“ ohne
Daten oder „eigene Annahme“. Eigene Annahmen liegen in den Einstellungen
(`prefs.sim`) und damit in der Sicherung; der Vorschlag bleibt sichtbar und
lässt sich mit einem Klick zurückholen.

## Server (`worker/`)

`worker/api.ts` enthält die Logik als reine Funktion `handleApi(req, deps)`;
`deps` bringt Umgebung, Datenbank (`worker/supabase.ts`), Stripe
(`worker/stripe.ts`) und Uhr mit. Tests laufen mit `MemoryRepo` und
`FakeStripe` ohne Netz (`worker/api.test.ts`, `worker/clients.test.ts`).

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/api/status` | Wartung und Hinweise, ohne Anmeldung |
| GET | `/api/me` | Abo, Freischaltungen, signierter Token |
| GET | `/api/account/export` | alle eigenen Daten als JSON (DSGVO Art. 15/20) |
| DELETE | `/api/account` | Konto löschen; kündigt das Abo, löscht den Stripe-Kunden (Art. 17) |
| POST | `/api/billing/checkout` | Stripe Checkout, nur von FREE zu einem bezahlten Tarif |
| POST | `/api/billing/portal` | Stripe Kundenportal: Wechsel, Kündigung, Zahlungsmittel, Rechnungen |
| GET | `/api/billing/invoices` | Rechnungen |
| POST | `/api/stripe/webhook` | Stripe-Ereignisse, signiert und idempotent |
| GET | `/api/admin/metrics` | MRR, ARR, Abwanderung (Näherung), Konten |
| GET | `/api/admin/users` | Suche (der Suchbegriff wird nicht protokolliert) |
| POST, DELETE | `/api/admin/grants` | Freischaltung von Hand, mit Grund und Ablauf |
| PUT | `/api/admin/overrides` | Funktionen je Person an oder aus |
| GET, POST, DELETE | `/api/admin/coupons` | Gutscheine (Stripe-Coupon plus Aktionscode) |
| GET, PUT | `/api/admin/flags` | Feature-Flags |
| GET, PUT | `/api/admin/settings` | Wartung, Beta für alle, Hinweistext |
| GET | `/api/admin/audit` | Protokoll |
| GET | `/api/admin/website` | Website-Statistik: Tageswerte und Summen je Art aus D1 (`STATS`), nur lesen |

Regeln:

- Jede Antwort ist JSON mit `Cache-Control: no-store`, `nosniff` und
  `Referrer-Policy: no-referrer`.
- **Verwaltung** nur für Konten in `public.admins`. Jede Aktion wird **vor**
  der Ausführung protokolliert; scheitert das Protokoll, passiert nichts.
- **Webhook:** Signatur mit Zeitfenster (5 Minuten), jedes Ereignis nur
  einmal (`stripe_events`), das Abo immer frisch von Stripe, veraltete
  Ereignisse ändern nichts.
- **Checkout:** Preise nur aus `STRIPE_PRICES` (der Browser nennt Tarif und
  Abrechnung, nie einen Preis), Steuer mit `STRIPE_AUTOMATIC_TAX=1`. Ist
  `STRIPE_CONSENT_TEXT` gesetzt, verlangt der Checkout eine ausdrückliche
  Zustimmung zu den AGB; der Text erscheint neben dem Häkchen.
- **Wartung** stoppt Käufe, nie Kündigungen oder das Kundenportal.

## Website-Statistik

Die Website (Homepage und Funnels, `worker/statistik.js` im Hauptordner)
zählt ohne Cookies und Kennungen und schreibt nur Tagessummen in die
D1-Tabelle `site_stats (day, kind, key, n)`: `view` (Seitenaufruf je Pfad),
`entry` (Besuch von außen je Einstiegsseite), `source`, `campaign`
(`quelle|kampagne`), `device`, `country`, `event` (Funnel-Schritte und
`…:anfrage`) und `lead_campaign`. Das Cockpit liest dieselbe Datenbank über
`GET /api/admin/website?from&to&since`: Tageswerte (Seitenaufrufe, Besuche,
Anfragen, Kalender geöffnet) ab `since`, Summen je Art im Zeitraum (höchstens
100 Werte je Art, der Rest als „(weitere)“), dazu der erste gezählte Tag. Nur
Admins, ohne Protokoll wie die Kennzahlen, höchstens 800 Tage je Abruf.

Alle Rechnungen stehen in `src/lib/domain/website.ts` und sind getestet:

| Kennzahl | Rechnung | Ohne Daten |
| --- | --- | --- |
| Anfragequote | Anfragen ÷ Besuche im selben Zeitraum | „–“ ohne Besuche |
| Vergleich | gleich langer Zeitraum direkt davor | nur, wenn er ganz gezählt wurde |
| Verlauf | bis 90 Tage je Tag, darüber volle Wochen rückwärts ab heute; Vorzeitraum Punkt für Punkt | Punkte vor dem ersten Zählen und angebrochene Wochen leer |
| Funnel | je Stufe die Summe im Zeitraum; Anteil an der Stufe davor und am Start (Summe ÷ Summe, keine Wege einzelner Personen); Engpass = kleinster Anteil mit mindestens 20 Fällen auf der Stufe davor | „–“ |
| Kalender | Stufe 1 bis 4 = aufgerundet 4 × Wert ÷ stärkster Tag des Monats; Jahr nach Schnitt je gezähltem Tag, damit angebrochene Monate vergleichbar sind | Tage vor dem ersten Zählen „–“, künftige leer |

Die Seite `src/components/pages/WebsitePage.tsx` lädt je Zeitraum, je
Kalenderjahr (mit dem Dezember davor für den Vergleich im Januar) und je
geöffnetem Tag und merkt sich die Antworten, solange sie offen ist. Im
Testmodus erzeugt `plan/TestTools.tsx` gekennzeichnete Beispieldaten mit
derselben Form wie die Serverantwort; im veröffentlichten Build fehlen sie.

## Datenbank

`0001_init.sql`: Profile, Abos (für Nutzer nur lesbar), Aufgabenfassungen,
Tage, Kontakte (nur Chiffrat), Tresor, Ziele, Rückblicke. Row Level Security
auf allen Tabellen; `anon` hat keine Rechte.

`0002_saas.sql`: `plan_limits`, `grants`, `feature_overrides`,
`feature_flags`, `app_settings`, `admins`, `admin_audit_log` (nur anhängen),
`stripe_events`, Team-Tabellen (vorbereitet), `private.effective_plan`,
Grenz-Trigger, Verwaltungsfunktionen nur für `service_role`.

## Daten und Migration

- Gerätespeicher `cockpit-v1` mit Schemaversion; ältere Stände und
  Sicherungen aus dem Prototyp werden beim Laden übernommen
  (`src/lib/domain/backup.ts`, `src/lib/store/local.ts`).
- Neue Felder kommen mit Standardwerten dazu (etwa `stop` und `stopSince` bei
  Kontakten, `sim` in den Einstellungen); unbekannte Werte werden verworfen,
  nicht übernommen.
- Die Sicherung enthält Daten und Einstellungen (`SETTING_KEYS`), seit
  Version 2 auch Rückmeldungen je Tag, eigene Abschlussfelder und Begriffe.
- Ein Tag (`DayRecord`) zählt neben Aktivität, Terminen, `clients`,
  `partners` und Umsatz die Rückmeldungen (`responses`) und die Werte der
  eigenen Abschlussfelder (`extra`, Kennung → Zahl). Fehlt ein Wert, ist er 0;
  ungültige Kennungen fallen beim Laden weg.
- Eigene Felder unter Gesundheit und Entwicklung (`src/lib/domain/own-tasks.ts`)
  sind gewöhnliche Aufgaben im Datensatz `tasks`: Bereich `personal`,
  Tagesziel 1 heißt abhaken, mehr heißt hochzählen. Neue Fassung ab heute
  über `reviseTasks`, also kein neues Format, keine eigene Umstellung, nichts
  Neues für den Abgleich in M3. Namen höchstens 40 Zeichen, eindeutig unter
  den aktiven Aufgaben ohne Rücksicht auf Groß- und Kleinschreibung. Eine
  archivierte Aufgabe gleichen Namens wird wieder aktiv statt doppelt
  angelegt; archivierte Akquise-Kanäle bleiben davon ausgenommen. Rückgängig
  stellt genau die Fassungen dieser Aufgabe von vorher her; war sie neu,
  verschwinden auch ihre seitdem gezählten Werte.
- Die Begriffe sind ein Datensatz `closing` (`src/lib/domain/closing.ts`):
  `names` für die zwei festen Felder (leer heißt Name ab Werk: Mandanten,
  Vertriebspartner), `extra` für bis zu vier eigene Felder mit fester
  Kennung, `removed` für entfernte Felder mit Werten (bis zu zwölf). Namen
  höchstens 32 Zeichen, Leerraum wird zu einem Leerzeichen, eindeutig ohne
  Rücksicht auf Groß- und Kleinschreibung. Ein neues Feld mit dem Namen eines
  entfernten holt dessen Kennung und Werte zurück. Beim Einlesen einer
  Sicherung kommen fremde Felder dazu; was nicht mehr passt, landet unter
  `removed`.
- Einmalige Umstellungen stehen in `migrated`. „npl-responses“ übernimmt
  Rückmeldungen aus dem Verlauf der Kontakte (erster Wechsel auf „Im
  Gespräch“ oder weiter) in die Tage, die noch keine gezählt haben; dasselbe
  geschieht beim Einlesen von Sicherungen unter Version 2. Neue Geräte
  starten mit erledigter Umstellung.
- Das persönliche Profil auf der Seite „Konto“ ist ein Datensatz `profile`
  (`src/lib/domain/profile.ts`): nur bekannte Felder, Längengrenzen, gültige
  Daten, Erlaubnisse aus einer festen Liste. Links entstehen nur für
  `https`, `http`, `mailto` und `tel`. Für den Abgleich zählt das Profil als
  ein Datensatz; eine eingelesene Sicherung ergänzt es Feld für Feld.
- Welche Profil-Bereiche sichtbar sind und in welcher Reihenfolge, steht in
  den Einstellungen (`prefs.profileWidgets`). Ohne eigene Wahl gilt der
  Vorschlag der Vorlage. Ausblenden löscht nie Angaben.
- Ausgeblendete Bereiche auf „Analyse“ und „Ziele“ stehen in
  `prefs.hiddenSections`, als Schlüssel aus dem festen Katalog
  `src/lib/domain/sections.ts` (etwa `analyse.verlauf`, `ziele.zielrechner`);
  unbekannte Schlüssel fallen beim Laden weg. Ausblenden ändert nur die
  Anzeige, gerechnet wird weiter mit allen Daten. Es ist in jedem Tarif frei,
  auch für gesperrte Vorschauen. Was in einer gesperrten Gruppe ausgeblendet
  ist, bleibt so gespeichert und steht erst mit dem Tarif wieder in der Liste
  „Ausgeblendet“; „Alle einblenden“ holt nur zurück, was dort steht. Der
  Schnellzugriff „Zielrechner öffnen“ und der Link `/cockpit/ziele#zielrechner`
  blenden den Rechner wieder ein.
- Beim Geräteabgleich (M3) gehört das Profil wie Kontakte nur verschlüsselt
  auf den Server. Eine Tabelle dafür gibt es noch nicht; `profiles` in der
  Datenbank hält nur den Anzeigenamen des Kontos.
- Ebenfalls für M3: `days` braucht Spalten für `responses` (Zahl) und `extra`
  (Kennung → Zahl, wie `counts`), die Begriffe (`closing`) einen eigenen
  Datensatz. Bis dahin liegen sie nur auf dem Gerät und in der Sicherung.

## Tests

| Befehl | Prüft |
| --- | --- |
| `npm test` | Fachlogik, Speicher, Tarife, Token, Worker, Build-Prüfung (Vitest) |
| `npm run e2e` | Oberfläche am Rechner und am Handy, gegen `wrangler dev` mit Testmodus |
| `npm run test:db` | Migrationen, Row Level Security, Tarifgrenzen, Verwaltungsfunktionen gegen echtes Postgres |
| `npm run typecheck`, `npm run lint` | TypeScript, ESLint |

Die Oberflächentests laufen an einem festen Tag (6. Dezember 2026) und
schlagen bei jeder Warnung in der Konsole fehl.
