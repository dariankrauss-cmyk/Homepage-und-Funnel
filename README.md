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

- Keine Cookies, kein Tracking, keine externen Schriften. Deshalb braucht die Seite kein Cookie-Banner.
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

### Eigene Domain

**Workers & Pages → darian-krauss → Settings → Domains & Routes → Add → Custom domain**, z. B.
`www.darian-krauss.de` (die Domain muss bei Cloudflare liegen). Danach in `site.config.mjs` die `url` anpassen.

### Optional: Schutz gegen Massenanfragen

In `wrangler.jsonc` ist ein Rate-Limit vorbereitet (5 Anfragen pro Minute je IP). Zum Aktivieren den
auskommentierten Block `ratelimits` einkommentieren.

## Vor dem Livegang

- [ ] Impressum und Erstinformation vollständig (`site.config.mjs` → `impressum`), rechtlich geprüft
- [ ] Datenschutzerklärung ergänzt (`datenschutz`: CRM, Kalender, Video-Call, Aufsichtsbehörde), rechtlich geprüft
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
worker/index.js     Lead-API: POST /api/lead → CRM-Webhook
src/pages/          Seiten
src/partials/       Bausteine (Kopf, Navigation, Formularfelder, Fußzeile)
src/static/         CSS, JS, Bilder, Videos, Sicherheits-Header (_headers), Weiterleitungen (_redirects)
test/               Tests für Build und Lead-API (npm test)
cockpit/            Die App als eigener Worker, siehe cockpit/README.md
```
