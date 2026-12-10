# Darian Krauß · Homepage und Funnel

Website für **Darian Krauß, Finanzberatung in Laut- und Gebärdensprache**, gebaut für **Cloudflare Workers**.
Inhalte und Design stammen aus der Strategie-Demo und dem Leitfaden-Funnel der Best Life Agency:
Schwarz und Gold, helle Funnel-Seiten, Kontakt ohne Anruf.

| Seite | Adresse | Zweck |
|---|---|---|
| Startseite | `/` | Wer ist Darian, Themen, Ablauf, Podcast, FAQ |
| Termin-Funnel | `/termin/` | Video, drei kurze Fragen, dann in den Kalender (Stufe 3 der Anzeigen) |
| Termin, Schritt 2 | `/termin/danke/` | Uhrzeit im Online-Kalender wählen |
| Leitfaden-Funnel | `/leitfaden/` | Finanz-Leitfaden 2027 als Freebie (PDF und DGS-Video) |
| Finanz-Check | `/finanz-check/` | Fünf Fragen, 90 Sekunden, Ergebnis, dann Leitfaden |
| Danke-Seite | `/leitfaden/danke/` | Bestätigung und nächster Schritt: Termin |
| Rechtliches | `/impressum/`, `/datenschutz/` | Vorlagen mit allen Pflichtfeldern |
| Statistik | `/statistik/` | Eigenen Browser von der Besucherstatistik ausnehmen (nicht verlinkt, nicht in Suchmaschinen) |

Wie die Seiten zusammenspielen und welche Texte dein CRM verschicken sollte, steht in [FUNNEL.md](FUNNEL.md).

## So funktioniert es

```
Clip / Anzeige ──▶ /termin/ oder /leitfaden/ oder /finanz-check/
                         │  Formular
                         ▼
              Cloudflare Worker  POST /api/lead
              prüft Angaben, Spam-Schutz (Honigtopf, Herkunft)
                         │
                         ▼
              dein CRM-Webhook (Secret LEAD_WEBHOOK_URL, z. B. FinSuites)
              ──▶ Mail mit Leitfaden, WhatsApp-Bestätigung, Erinnerung
```

- Keine Tracking-Cookies, kein Google Analytics, keine externen Schriften. Deshalb braucht die Seite kein Cookie-Banner.
- Eine eigene Besucherstatistik zählt auf dem Server nur Tagessummen ohne personenbezogene Daten
  (siehe „Besucherstatistik ohne Cookies“). Ansehen kannst du sie im Cockpit unter **Website**.
- Videos starten stumm mit Untertiteln, „Ton an“ schaltet den Ton zu. Gebärden werden nie abgeschnitten.
- Kampagnen-Kennungen aus dem Link (`utm_source`, `utm_campaign` …) gehen mit jeder Anfrage ins CRM.

## Inhalte anpassen

Fast alles, was du ändern musst, steht in **`site.config.mjs`**: E-Mail, WhatsApp-Nummer, Kalender-Link,
Social-Links, Videos, Porträt, Impressum und Datenschutz-Angaben. Leere Felder werden ausgeblendet
oder im Impressum gelb markiert. Beim Bauen listet die Konsole auf, was noch fehlt.

- **Texte der Seiten:** `src/pages/…/index.html`
- **Kopf, Navigation, Fußzeile:** `src/partials/`
- **Design:** `src/static/assets/style.css`
- **Videos:** MP4 nach `src/static/videos/` legen (höchstens 25 MB pro Datei), Untertitel als `.vtt` daneben,
  dann den Pfad in `site.config.mjs` unter `videos` eintragen, z. B. `"/videos/vorstellung.mp4"`.
- **Porträt:** z. B. `src/static/bilder/darian.jpg` und in `site.config.mjs` `portrait: "/bilder/darian.jpg"`.
- **Logo:** Sobald das DANOKA-Logo da ist, ersetzt es das „DK“ in `src/partials/marke.html`.

## Lokal ansehen

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.

```bash
npm install
cp .dev.vars.example .dev.vars   # optional: Webhook für lokale Tests eintragen
npm run dev                       # http://localhost:8787
npm test                          # Build und Lead-API prüfen
```

Ohne Webhook nimmt die Seite Anfragen trotzdem an und schreibt sie nur ins Log (praktisch zum Testen).

## Auf Cloudflare veröffentlichen

### Weg A: Cloudflare mit GitHub verbinden (empfohlen)

Danach geht jede Änderung auf GitHub automatisch online.

1. Im [Cloudflare-Dashboard](https://dash.cloudflare.com) zu **Workers & Pages** gehen und **Erstellen** wählen.
2. **Repository importieren** (Import a repository), GitHub verbinden und `homepage-und-funnel` auswählen.
3. Projektname **`darian-krauss`** lassen (muss zu `name` in `wrangler.jsonc` passen).
   Build-Befehl leer lassen, Deploy-Befehl `npx wrangler deploy` (Standard). Cloudflare baut die Seite dabei selbst.
4. **Speichern und bereitstellen.** Die Seite ist dann unter
   `https://darian-krauss.misty-hat-6afe.workers.dev` erreichbar.

Cloudflare veröffentlicht den Haupt-Branch (`main`). Die Arbeit liegt zunächst im Branch
`claude/homepage-funnel-leitfaden-zringm`: Entweder per Pull Request nach `main` übernehmen oder in
Cloudflare unter **Settings → Build → Branch control** den Branch auswählen. Andere Branches bekommen
eigene Vorschau-Adressen.

### Das Cockpit: eigener Worker im Ordner `cockpit/`

Die App (Arbeitstitel „Cockpit“) liegt in `cockpit/` und läuft als zweiter
Worker `cockpit` aus demselben Repository. Einrichtung und Befehle stehen in
[`cockpit/README.md`](cockpit/README.md) unter „Auslieferung über Cloudflare“.
Damit nicht jeder Push beide Worker baut: hier bei der Homepage unter
**Settings → Build → Build watch paths** `cockpit/*` ausschließen.

### Weg B: Vom eigenen Rechner

```bash
npx wrangler login
npm run deploy
```

### Webhook für die Formulare eintragen

Damit Anfragen in deinem CRM landen, den Webhook als **Secret** hinterlegen:

- im Dashboard: **Workers & Pages → darian-krauss → Settings → Variables and Secrets → Add**,
  Typ **Secret**, Name `LEAD_WEBHOOK_URL`, Wert: die Webhook-Adresse aus FinSuites (oder Zapier, Make, n8n …),
- oder per Konsole: `npx wrangler secret put LEAD_WEBHOOK_URL`.

Mehrere Ziele mit Komma trennen. Fällt der Webhook aus, bekommt die Person eine Fehlermeldung mit
WhatsApp- und E-Mail-Alternative, und die Anfrage steht in den Logs (**Workers → darian-krauss → Logs**).

### Besucherstatistik ohne Cookies

Der Worker zählt Seitenaufrufe, Besuche, Quellen, Kampagnen, Schritte in den Funnels und Anfragen und
speichert davon nur Tagessummen in einer Cloudflare-D1-Datenbank: Tag, was gezählt wurde, Anzahl. Keine
Cookies, keine Kennungen, keine IP-Adressen, keine Uhrzeiten. Ohne Datenbank läuft die Seite wie bisher,
es wird nur nichts gezählt.

| Gezählt | Wann |
|---|---|
| Seitenaufruf | Jede ausgelieferte Seite, ohne Bots und ohne Vorabrufe des Browsers |
| Besuch | Seitenaufruf von außen (ohne Herkunftsseite oder von einer fremden Seite), nicht durch Neuladen. Nur dafür zählen Quelle, Kampagne, Gerätetyp (Handy, Tablet, Computer) und Land |
| Quelle | `utm_source` im Link, sonst die Domain der Herkunftsseite (Google, Instagram …), sonst „direkt“ |
| Kampagne | `utm_source` und `utm_campaign` (ersatzweise `utm_medium`) aus dem Link |
| Funnel-Schritt | „Formular begonnen“, „Frage 1 beantwortet“ … meldet `statistik.js` an `POST /api/schritt`, nur feste Namen, je Seitenaufruf höchstens einmal |
| Anfrage | Zählt `/api/lead`, sobald ein Formular angenommen wurde, mit der Kampagne aus dem Link der Formularseite |

Einmalig einrichten:

1. Datenbank in der EU anlegen: `npx wrangler d1 create website-statistik --jurisdiction eu`
2. Die ausgegebene `database_id` in **beiden** `wrangler.jsonc` eintragen, hier und in `cockpit/wrangler.jsonc`,
   jeweils im vorbereiteten Block `d1_databases`, und den Block einkommentieren.
3. Beide Worker neu veröffentlichen. Die Tabelle legt die Website beim ersten Aufruf selbst an.

**Eigene Aufrufe nicht mitzählen:** Auf jedem deiner Geräte einmal `/statistik/` öffnen und „Diesen Browser
nicht mehr zählen“ wählen. Das setzt das Cookie `statistik=aus`, nur auf diesem Gerät und nur für diesen Zweck.
Die Datenschutzerklärung beschreibt die Statistik im Abschnitt „Besucherstatistik ohne Cookies“; der Text ist
eine Vorlage und muss wie der Rest rechtlich geprüft werden.

### Eigene Domain

**Workers & Pages → darian-krauss → Settings → Domains & Routes → Add → Custom domain**, z. B.
`www.darian-krauss.de` (die Domain muss bei Cloudflare liegen). Danach in `site.config.mjs` die `url` anpassen.

### Optional: Schutz gegen Massenanfragen

In `wrangler.jsonc` ist ein Rate-Limit vorbereitet (5 Anfragen pro Minute je IP). Zum Aktivieren den
auskommentierten Block `ratelimits` einkommentieren.

## Vor dem Livegang

- [ ] Impressum und Erstinformation vollständig (`site.config.mjs` → `impressum`), rechtlich geprüft
- [ ] Datenschutzerklärung ergänzt (`datenschutz`: CRM, Kalender, Video-Call, Aufsichtsbehörde), rechtlich geprüft
- [ ] Besucherstatistik eingerichtet (D1-Datenbank, siehe oben) und eigene Geräte unter `/statistik/` ausgenommen
- [ ] E-Mail-Adresse und WhatsApp-Nummer eingetragen
- [ ] Kalender-Link eingetragen (`kalender.url`) und im Kalender die WhatsApp-Bestätigung aktiv
- [ ] `LEAD_WEBHOOK_URL` gesetzt und eine Test-Anfrage im CRM angekommen
- [ ] Double-Opt-In für die Leitfaden-Mail im CRM eingerichtet (Pflicht für E-Mail-Werbung)
- [ ] Leitfaden-PDF und DGS-Video fertig und in der Mail verlinkt
- [ ] Videos mit Untertiteln eingebunden, Porträt hochgeladen
- [ ] Instagram-Link geprüft (aus dem Anzeigen-Entwurf übernommen: `da.no.ka`)
- [ ] In `site.config.mjs` **`live: true`** setzen: Vorschau-Leiste verschwindet, Google darf die Seite aufnehmen

## Projektstruktur

```
site.config.mjs     Alle persönlichen Angaben an einer Stelle
build.mjs           Baut src/ nach dist/ (ohne Zusatzpakete), prüft alle internen Links
wrangler.jsonc      Cloudflare-Konfiguration (Worker, Static Assets, Build)
worker/index.js     Lead-API: POST /api/lead → CRM-Webhook, Schritte (POST /api/schritt), /statistik/
worker/statistik.js Besucherstatistik ohne Cookies (Tagessummen in D1)
src/pages/          Seiten
src/partials/       Bausteine (Kopf, Navigation, Formularfelder, Fußzeile)
src/static/         CSS, JS, Bilder, Videos, Sicherheits-Header (_headers), Weiterleitungen (_redirects)
test/               Tests für Build, Lead-API und Statistik (npm test)
cockpit/            Die App als eigener Worker, siehe cockpit/README.md
```
