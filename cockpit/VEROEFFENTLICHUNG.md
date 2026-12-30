# Veröffentlichung: alle Schritte bis zum Verkauf

Diese Anleitung führt vom jetzigen Stand bis zum Verkauf. Fertig und getestet
sind Oberfläche, Tarife, Freischaltung, Server-Schnittstelle (`worker/`),
Datenbank-Schema und Auslieferung. Was jetzt noch fehlt, sind Konten bei
Supabase, Stripe und Cloudflare, Entscheidungen und Rechtstexte. Code ändert
sich dabei nur an den Stellen, die unten ausdrücklich genannt sind.

Grundregeln für alle Schritte:

- **Geheimnisse** (service_role, Stripe-Schlüssel, Webhook-Secret, privater
  Signaturschlüssel) gehören nur in Cloudflare-Secrets, nie ins Repository,
  nie in eine `NEXT_PUBLIC_`-Variable und nie in einen Chat.
  `scripts/check-build.mjs` bricht jeden Build ab, in dessen Browser-Code ein
  solcher Schlüssel steckt.
- **Erst testen, dann live:** alles zuerst mit dem Stripe-Testmodus und einem
  eigenen Supabase-Projekt für Tests, danach dasselbe mit Live-Schlüsseln.
- Der **Testmodus der App** (simulierter Tarif) ist nur im Testbuild
  enthalten. Ein Build mit `NEXT_PUBLIC_PLAN_SOURCE=server` oder bei
  Cloudflare (`WORKERS_CI`) scheitert, sobald `NEXT_PUBLIC_DEV_TOOLS=1`
  gesetzt ist.

## Checkliste in Reihenfolge

1. [ ] Entscheidungen: Name, Domain, Steuerstatus, Preise (Abschnitt 1)
2. [ ] Produkt: offene Punkte vor dem Verkauf (Abschnitt 2)
3. [ ] Supabase: Projekt, Migrationen, Anmeldung, E-Mail, erster Admin (Abschnitt 3)
4. [ ] Signaturschlüssel für Freischaltungen erzeugen (Abschnitt 4)
5. [ ] Stripe im Testmodus: Produkte, Preise, Portal, Webhook, Steuer (Abschnitt 5)
6. [ ] Cloudflare: Worker, Secrets, Variablen, Domain, Schutz, Website-Statistik (Abschnitt 6)
7. [ ] Rechtstexte prüfen lassen und auf der Homepage veröffentlichen (Abschnitt 7)
8. [ ] Ende-zu-Ende-Test im Stripe-Testmodus (Abschnitt 8)
9. [ ] Live schalten (Abschnitt 9)
10. [ ] Betrieb: Überwachung, Sicherungen, Schlüsselwechsel (Abschnitt 10)

## 1. Entscheidungen

| Punkt | Wo es wirkt |
| --- | --- |
| **Produktname** | Nur `src/lib/brand.ts` (jetzt Platzhalter „Cockpit“, „Arbeitstitel“). Vorher Marke prüfen (DPMA, EUIPO), Domain sichern. |
| **Domain** | `APP_URL`, Supabase-Weiterleitungen, Stripe-Webhook, `public/_headers`. Empfohlen: eigene Subdomain, etwa `app.<domain>`. |
| **Steuerstatus** | Mit Umsatzsteuer: Preise inklusive USt, Stripe Tax an (Abschnitt 5.6). Als Kleinunternehmer (§ 19 UStG): keine USt; dann auf der Tarifseite (`src/components/pages/PlanPage.tsx`) „Preise inklusive gesetzlicher Umsatzsteuer“ ersetzen durch „Gemäß § 19 UStG wird keine Umsatzsteuer berechnet“ und `STRIPE_AUTOMATIC_TAX` leer lassen. Mit Steuerberatung klären, auch OSS für Kunden im EU-Ausland. |
| **Preise** | `src/lib/plans/config.ts` (in Cent) und die Stripe-Preise müssen gleich sein: PLUS 14,90 € im Monat und 149 € im Jahr, PREMIUM 29,90 € und 299 €. Wer Preise ändert, ändert beide Stellen. |
| **Probezeit** | `TRIAL_DAYS`, etwa `14`. Gilt nur für das erste Abo eines Kontos. |
| **Grenzen** | FREE 10 Aufgaben, 30 Kontakte, 30 Tage Verlauf, 2 Farbwelten; PLUS 25, 500, 365, 9; PREMIUM unbegrenzt. Stehen in `config.ts` und in `supabase/migrations/0002_saas.sql`; `sql-limits.test.ts` prüft, dass beide gleich sind. Die Kontaktgrenze stammt aus der früheren Namensliste und steht nicht mehr auf der Tarifseite; vor dem Geräteabgleich entscheiden, ob sie wegfällt (ARCHITEKTUR.md, „Konfiguration“). |

## 2. Produkt: offen vor dem Verkauf

- **Geräteabgleich (`cloud.sync`) ist noch nicht gebaut.** Die Tarifseite
  zeigt ihn deshalb bei PLUS als „in Vorbereitung“, nie als enthalten
  (`soon: true` in `config.ts`). Bis er kommt, liegen alle Daten auf dem Gerät,
  und die App sagt das selbst („Nur dieses Gerät“, Sicherung unter „Daten“).
  Gebaut wird er mit M3: Abgleich über die vorhandene Warteschlange und
  `mergeRemote`, Kontakte, Notizen und Rückblicke Ende-zu-Ende verschlüsselt
  (Tresor in `src/lib/crypto`, Schema in `0001_init.sql`), dazu die
  Tresor-Oberfläche (Tresor-Passwort, Wiederherstellungsschlüssel, je Gerät
  entsperren). Neu dazu: Spalten für Rückmeldungen und eigene Abschlussfelder
  in `days` und ein Datensatz für die Begriffe (`closing`). Danach
  `soon: true` entfernen.
- **Kündigungsweg nach § 312k BGB:** Das Cockpit verlinkt „Verträge hier
  kündigen“ auf `<NEXT_PUBLIC_LEGAL_BASE>/kuendigen`. Diese Seite fehlt noch auf
  der Homepage. Sie braucht: ein Formular ohne Anmeldung (Name, E-Mail des
  Kontos, ordentlich oder außerordentlich mit Grund, gewünschter Zeitpunkt),
  einen Knopf „jetzt kündigen“ und eine Eingangsbestätigung per E-Mail
  (dauerhafter Datenträger). Angemeldete Personen können zusätzlich jederzeit
  im Stripe-Kundenportal kündigen („Abo, Zahlung und Kündigung“ unter Tarif).
  Umsetzung mit Anwalt abstimmen.
- **Homepage:** Rechtstexte (Abschnitt 7) und ein Link ins Cockpit. Die
  Homepage im Hauptordner hat schon `/impressum` und `/datenschutz` für die
  Beratung; beide müssen um das Cockpit ergänzt werden, oder das Cockpit
  bekommt eigene Seiten.

## 3. Supabase

1. **Projekt anlegen**, Region **Frankfurt (eu-central-1)**. Ein zweites
   Projekt für Tests ist empfehlenswert. Das Datenbank-Passwort im
   Passwort-Manager ablegen.
2. **Migrationen einspielen**, in dieser Reihenfolge, im SQL-Editor oder per
   `psql "<Verbindungs-URL>" -f …`:
   1. `supabase/migrations/0001_init.sql`
   2. `supabase/migrations/0002_saas.sql`

   Vorher lokal prüfen: `npm run test:db` (braucht nur die Postgres-Programme).
3. **Anmeldung** (Authentication → Sign In / Providers → Email):
   - E-Mail mit Passwort an, **„Confirm email“ an**. Ohne bestätigte E-Mail
     verweigert der Server den Kauf (403).
   - Mindestlänge Passwort: **10** (die App verlangt dasselbe), Schutz vor
     bekannten Passwörtern einschalten, wenn der Tarif das bietet.
   - URL Configuration: **Site URL** = `APP_URL`,
     **Redirect URLs** = `<APP_URL>/cockpit/konto` (für Bestätigung und
     „Passwort vergessen“).
4. **E-Mail-Versand:** eigenen SMTP-Anbieter mit Sitz oder Rechenzentrum in
   der EU eintragen (Authentication → Emails → SMTP). Für die Absender-Domain
   SPF, DKIM und DMARC setzen. Die Vorlagen (Bestätigung, Passwort
   zurücksetzen, E-Mail ändern) auf Deutsch und in Du-Form übersetzen.
   Ohne eigenen SMTP verschickt Supabase nur wenige Mails pro Stunde.
5. **Schlüssel** (Project Settings → API Keys): der öffentliche `anon`-Schlüssel
   kommt in den Build (`NEXT_PUBLIC_SUPABASE_ANON_KEY`), der
   `service_role`-Schlüssel nur als Cloudflare-Secret. Der Worker ist auf die
   bisherigen JWT-Schlüssel (`anon`, `service_role`) getestet; wer die neuen
   Schlüssel (`sb_publishable_…`, `sb_secret_…`) nutzen will, prüft das vorher
   im Testprojekt.
6. **Ersten Admin anlegen:** im Cockpit ein Konto anlegen und bestätigen,
   dann im SQL-Editor:

   ```sql
   select id, email from auth.users where email = '<deine E-Mail>';
   insert into public.admins (user_id, note) values ('<id von oben>', 'Inhaber');
   ```

   Danach erscheint „Verwaltung“ in der Navigation. Jede Aktion dort wird vor
   der Ausführung protokolliert (`admin_audit_log`).
7. **Sicherungen:** tägliche Sicherungen prüfen; Point-in-Time-Recovery
   einschalten, sobald zahlende Kunden da sind (kostenpflichtiges Add-on).
8. **Vertrag zur Auftragsverarbeitung** (DPA) mit Supabase abschließen
   (Dashboard → Organization → Legal Documents).

## 4. Signaturschlüssel für Freischaltungen

Der Worker signiert die Freischaltungen (ES256); der Browser prüft nur die
Signatur. Einmal erzeugen:

```bash
cd cockpit
npm run key:entitlements
```

- Den **privaten** Schlüssel (eine JSON-Zeile mit `"d"`) als Secret eintragen:
  `npx wrangler secret put ENTITLEMENTS_PRIVATE_JWK`. Die Ausgabe danach
  löschen; der Schlüssel wird nirgends gespeichert.
- Den **öffentlichen** Schlüssel als Build-Variable
  `NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY` eintragen. `check-build.mjs` lehnt
  einen Build ab, wenn dort versehentlich der private Schlüssel steht.

## 5. Stripe (zuerst im Testmodus)

1. **Konto aktivieren:** Unternehmensdaten, Bankkonto, Zahlungsbeschreibung
   in der Abrechnung (Statement Descriptor), Logo und Farben für Checkout und
   Rechnungen.
2. **Produkte und Preise** (Product catalog): zwei Produkte, PLUS und
   PREMIUM, je ein Preis monatlich und jährlich, Währung EUR, wiederkehrend.
   Steuerverhalten **inklusive** (mit USt) bzw. ohne USt als Kleinunternehmer.
   Die Preis-IDs als Variable `STRIPE_PRICES` (genau diese vier Schlüssel):

   ```json
   {"plus_month":"price_…","plus_year":"price_…","premium_month":"price_…","premium_year":"price_…"}
   ```

3. **Checkout-Einstellungen:** „Limit customers to one subscription“
   einschalten. Der Server lässt ohnehin nur einen Kauf aus FREE zu; Wechsel
   laufen über das Kundenportal.
4. **Kundenportal** (Settings → Billing → Customer portal): Rechnungen,
   Zahlungsmethode und Rechnungsadresse ändern; **Tarif wechseln** zwischen
   allen vier Preisen; **Kündigen zum Ende des Zeitraums**; Rücksprung-Adresse
   setzt der Server (`<APP_URL>/cockpit/tarif`).
5. **Fehlgeschlagene Zahlungen** (Settings → Billing → Subscriptions and
   emails): Smart Retries an, nach dem letzten Versuch **Abo kündigen**.
   Kunden-E-Mails für fehlgeschlagene Zahlungen und ablaufende Karten an.
   Das Cockpit lässt bei „Zahlung offen“ sieben Tage weiterarbeiten und zeigt
   einen Hinweis.
6. **Steuer:** Stripe Tax einrichten (Registrierung Deutschland, bei Bedarf
   OSS), dann `STRIPE_AUTOMATIC_TAX=1`. Der Checkout fragt dann Adresse und
   USt-ID ab. Rechnungen: in Stripe Rechnungsnummern-Präfix und Pflichtangaben
   (Anschrift, Steuernummer oder USt-ID) hinterlegen.
7. **Zustimmung im Checkout** (empfohlen, mit Anwalt): In Stripe unter
   Settings → Public details die AGB-Adresse eintragen und den geprüften Text
   als Variable `STRIPE_CONSENT_TEXT` setzen, etwa zu AGB und sofortigem
   Beginn mit Hinweis zum Widerrufsrecht. Gesetzt, verlangt der Checkout einen
   Haken vor dem Kauf (höchstens 1200 Zeichen).
8. **Webhook** (Developers → Webhooks → Add endpoint):
   - URL: `<APP_URL>/api/stripe/webhook`
   - Ereignisse: `checkout.session.completed`,
     `checkout.session.async_payment_succeeded`,
     `customer.subscription.created`, `customer.subscription.updated`,
     `customer.subscription.deleted`, `customer.subscription.paused`,
     `customer.subscription.resumed`, `customer.subscription.trial_will_end`,
     `invoice.paid`, `invoice.payment_succeeded`, `invoice.payment_failed`,
     `invoice.payment_action_required`, `invoice.marked_uncollectible`
   - Das Signing Secret (`whsec_…`) als Secret `STRIPE_WEBHOOK_SECRET`.
   - Der Server prüft Signatur und Zeitfenster, verarbeitet jedes Ereignis nur
     einmal und liest das Abo immer frisch von Stripe.
9. **Gutscheine** legt die Verwaltung im Cockpit an (Stripe-Coupon plus
   Aktionscode). Ohne Gutschein zeigt der Checkout ein Feld für Aktionscodes.
10. **Vertrag zur Auftragsverarbeitung:** Stripe ist für Zahlungsdaten selbst
    Verantwortlicher; die Stripe-Datenschutzhinweise in der Datenschutzerklärung
    nennen.

## 6. Cloudflare

1. **Worker verbinden:** Workers & Pages → Create → mit GitHub dieses
   Repository; Name **`cockpit`** (muss zu `wrangler.jsonc` passen), Root
   directory `cockpit`, Build command `npm ci`, Deploy command
   `npx wrangler deploy`. Unter Settings → Build → Build watch paths nur
   `cockpit/*`. Branch: `main` oder unter Branch control den Arbeits-Branch.
2. **Secrets** (Settings → Variables and Secrets, Typ „Secret“, oder per
   `npx wrangler secret put NAME`):

   | Secret | Inhalt |
   | --- | --- |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role-Schlüssel (Abschnitt 3.5) |
   | `STRIPE_SECRET_KEY` | `sk_test_…`, später `sk_live_…` |
   | `STRIPE_WEBHOOK_SECRET` | `whsec_…` (Abschnitt 5.8) |
   | `ENTITLEMENTS_PRIVATE_JWK` | privater Schlüssel (Abschnitt 4) |

3. **Variablen** (Typ „Text“, bleiben bei jedem Deploy erhalten):

   | Variable | Beispiel |
   | --- | --- |
   | `SUPABASE_URL` | `https://<projekt>.supabase.co` |
   | `APP_URL` | `https://app.<domain>` (ohne `/` am Ende) |
   | `STRIPE_PRICES` | JSON aus Abschnitt 5.2 |
   | `TRIAL_DAYS` | `14` oder leer |
   | `STRIPE_AUTOMATIC_TAX` | `1` oder leer |
   | `STRIPE_CONSENT_TEXT` | geprüfter Zustimmungstext oder leer |

4. **Build-Variablen** (Settings → Build → Variables and secrets). Sie stehen
   später im Browser, deshalb nur öffentliche Werte:

   | Build-Variable | Wert |
   | --- | --- |
   | `NEXT_PUBLIC_PLAN_SOURCE` | `server` |
   | `NEXT_PUBLIC_SUPABASE_URL` | wie `SUPABASE_URL` |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon-Schlüssel |
   | `NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY` | öffentlicher Schlüssel (Abschnitt 4) |
   | `NEXT_PUBLIC_LEGAL_BASE` | Adresse der Homepage mit den Rechtstexten, etwa `https://<domain>` |
   | `NEXT_PUBLIC_SITE_URL` | optional: Adresse der Website mit den Funnels, für den Link auf deren `/statistik/` |

   **Nie** `NEXT_PUBLIC_DEV_TOOLS` setzen. Fehlt eine der Variablen oder ist
   ein Wert falsch, bricht `check-build.mjs` den Build mit einem Satz ab.
5. **Eigene Domain:** Worker → Settings → Domains & Routes → Custom domain.
   Danach `APP_URL`, Supabase-Weiterleitungen und Stripe-Webhook auf diese
   Adresse stellen.
6. **Content-Security-Policy:** in `public/_headers` bei `connect-src`
   `https://*.supabase.co wss://*.supabase.co` durch die genaue
   Projektadresse ersetzen (eine Code-Änderung, danach neu bauen).
7. **Schutz:** Security → WAF → Rate limiting rules, etwa höchstens
   20 Anfragen pro Minute und IP auf `/api/billing/*` und `/api/account*`,
   60 auf `/api/me`. `/api/stripe/webhook` von Bot-Abwehr und Challenges
   ausnehmen, sonst erreichen Stripe-Ereignisse den Server nicht.
8. **Protokolle:** Workers → cockpit → Logs (in `wrangler.jsonc`
   eingeschaltet). Benachrichtigungen für Fehlerquoten einrichten.

### Website-Statistik

Die Seite „Website“ im Cockpit zeigt Besuche, Seitenaufrufe, Anfragen, die
drei Funnels mit Engpass, Quellen, Kampagnen und einen Kalender der Website
(Homepage und Funnels). Gezählt wird im Worker der Website ohne Cookies und
ohne personenbezogene Daten; gespeichert sind nur Tagessummen (Tag, Art,
Wert, Anzahl) in der Cloudflare-D1-Datenbank `website-statistik`. Das
Cockpit liest sie nur, und nur für Admins: `/api/admin/website` prüft das
bei jeder Anfrage auf dem Server.

1. Datenbank in der EU anlegen, einmal für beide Worker:
   `npx wrangler d1 create website-statistik --jurisdiction eu`
2. Die ausgegebene `database_id` im `wrangler.jsonc` der Website und in
   `cockpit/wrangler.jsonc` eintragen und dort jeweils den vorbereiteten
   Block `d1_databases` (Binding `STATS`) einkommentieren.
3. Beide Worker neu veröffentlichen. Die Website legt die Tabelle beim
   ersten Aufruf selbst an; bis dahin zeigt das Cockpit „Noch keine Besuche
   gezählt“.
4. Auf den eigenen Geräten `/statistik/` der Website öffnen und „Diesen
   Browser nicht mehr zählen“ wählen, damit eigene Aufrufe nicht mitzählen.
5. Optional `NEXT_PUBLIC_SITE_URL` setzen (Build-Variable, Schritt 4): Dann
   verlinkt die Seite „Website“ direkt auf `/statistik/`.

Fehlt die Datenbank, antwortet `/api/admin/website` mit 503, und die Seite
zeigt diese Schritte. Ohne Datenbank zählt die Website nichts, alles andere
läuft unverändert.

## 7. Rechtstexte (anwaltlich prüfen lassen)

Die Texte liegen auf der Homepage unter `NEXT_PUBLIC_LEGAL_BASE`; das Cockpit
verlinkt sie auf jeder Seite (am Rechner in der Seitenleiste, am Handy unter
„Mehr“), auf der Tarifseite und bei der Registrierung. Erwartete Pfade:

| Pfad | Inhalt |
| --- | --- |
| `/impressum` | Anbieterkennzeichnung nach § 5 DDG, auch für das Cockpit |
| `/datenschutz` | Datenschutzerklärung: Supabase (Konten, Daten, Frankfurt), Cloudflare (Auslieferung, Protokolle), Stripe (Zahlung), E-Mail-Anbieter; Rechtsgrundlagen, Speicherdauer, Rechte. Gerätespeicher (`localStorage`) ist für die Funktion nötig, ein Einwilligungsbanner nach § 25 TDDDG braucht es dafür nicht; Analyse-Dienste gibt es keine. Das persönliche Profil (Seite „Konto“: Kontaktdaten, Beruf, Zulassungen, Geburtstag, Notizen) liegt nur dort; mit dem Geräteabgleich nur verschlüsselt auf dem Server. |
| `/agb` | Nutzungsbedingungen: Leistung je Tarif, Laufzeit und Verlängerung, Kündigung zum Ende des Zeitraums, Preisänderungen, Verfügbarkeit, Haftung, Datenexport |
| `/widerruf` | Widerrufsbelehrung mit Muster-Formular; vorzeitiger Beginn nach § 356 Abs. 4 und 5 BGB und Wertersatz nach § 357a BGB |
| `/kuendigen` | Kündigungsseite nach § 312k BGB (Abschnitt 2) |

Die **Besucherstatistik der Website** (Seite „Website“) gehört in die
Datenschutzerklärung der Website, nicht in die des Cockpits: Gezählt wird
dort, das Cockpit liest nur Tagessummen ohne Personenbezug. Die Vorlage steht
in `src/pages/datenschutz/index.html` der Website (Abschnitt „Besucherstatistik
ohne Cookies“) und gehört ebenfalls zur anwaltlichen Prüfung.

Weitere Pflichten:

- **Verträge zur Auftragsverarbeitung** mit Supabase, Cloudflare und dem
  E-Mail-Anbieter; Verzeichnis der Verarbeitungstätigkeiten (Art. 30 DSGVO)
  und technische und organisatorische Maßnahmen dokumentieren.
- **Bestellknopf (§ 312j Abs. 3 BGB):** Der Stripe-Checkout beschriftet ihn
  mit „Abonnieren“. Anwaltlich klären, ob das reicht; sonst einen eigenen
  Bestellschritt mit „zahlungspflichtig bestellen“ vorschalten.
- **Preisangaben:** Endpreise inklusive Umsatzsteuer stehen auf der
  Tarifseite (PAngV); bei Kleinunternehmern anpassen (Abschnitt 1).
- **Aufbewahrung:** Rechnungen liegen bei Stripe; Exporte für die
  Buchhaltung regelmäßig sichern (GoBD, 8 bis 10 Jahre).
- **Barrierefreiheit (BFSG):** Kleinstunternehmen sind für Dienstleistungen
  ausgenommen; die App folgt trotzdem WCAG (Tastatur, Kontraste, 44 px
  Tippflächen, Bewegung reduzierbar).

## 8. Ende-zu-Ende-Test im Stripe-Testmodus

Mit Testschlüsseln (`sk_test_…`) auf einer Vorschau-Adresse oder der
echten Domain, bevor zahlende Kunden kommen. Testkarten: `4242 4242 4242 4242`
(klappt), `4000 0000 0000 0341` (Karte wird gespeichert, spätere Zahlungen
scheitern), `4000 0027 6000 3184` (verlangt 3-D Secure); Ablaufdatum in der
Zukunft, beliebige Prüfziffer.

| Ablauf | Erwartung |
| --- | --- |
| Konto anlegen, E-Mail bestätigen | Bestätigungs-Mail auf Deutsch, Rücksprung nach `/cockpit/konto` |
| Kauf ohne bestätigte E-Mail | Server lehnt ab, Hinweis im Cockpit |
| PLUS monatlich kaufen (4242) | Nach Rückkehr „Danke!“; Tarif wechselt binnen Sekunden auf PLUS (Webhook) |
| Kauf mit 3-D Secure (3184) | Bestätigung im Checkout, danach PLUS |
| Wechsel PLUS → PREMIUM im Portal | Sofort PREMIUM, Rechnung mit anteiliger Verrechnung |
| Wechsel PREMIUM → FREE (Kündigung) | Bis zum Ende des Zeitraums PREMIUM, danach FREE; alle Daten bleiben, über der Grenze nur keine Neuanlagen |
| Zahlung scheitert (0341, Abo mit Test-Uhr vorspulen) | Hinweis „Zahlung offen“, sieben Tage weiter nutzbar, danach FREE |
| Gutschein aus der Verwaltung | Rabatt im Checkout, Eintrag im Protokoll |
| Webhook erneut senden (Stripe → Webhooks → Resend) | Keine doppelte Wirkung |
| Konto löschen | Abo gekündigt, Stripe-Kunde gelöscht, Daten weg |
| Datenexport unter Konto | JSON mit allen eigenen Daten |
| Verwaltung | Kennzahlen, Suche, Freischaltung von Hand mit Grund; alles im Protokoll |

Stripe-Test-Uhren (Billing → Test clocks) spulen Verlängerung, Probezeit-Ende
und Mahnlauf vor, ohne Tage zu warten.

## 9. Live schalten

1. In Stripe dieselben Produkte, Preise, Portal-Einstellungen und den
   Webhook im **Live-Modus** anlegen (Testdaten werden nicht übernommen).
2. In Cloudflare `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` und
   `STRIPE_PRICES` auf die Live-Werte stellen, `APP_URL` prüfen, neu deployen.
3. Einen echten Kauf mit eigener Karte machen und danach erstatten.
4. **Go-live-Prüfung:**
   - [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`, `npm run test:db` grün
   - [ ] Build-Log zeigt „check-build: Produktions-Build ohne Testmodus und ohne Geheimnisse, Tarife vom Server“
   - [ ] Unter Einstellungen gibt es keinen Abschnitt „Testmodus“
   - [ ] Impressum, Datenschutz, AGB, Widerruf und „Verträge hier kündigen“ erreichbar
   - [ ] Registrierung, Bestätigung, Passwort vergessen funktionieren mit echten Mails
   - [ ] Webhook in Stripe ohne Fehler, Ereignisse kommen an
   - [ ] Erster Admin eingetragen, Verwaltung erreichbar, Protokoll schreibt mit
   - [ ] Website-Statistik zeigt Zahlen, eigene Geräte unter `/statistik/` ausgenommen
   - [ ] Sicherungen in Supabase aktiv
   - [ ] Rate-Limits in Cloudflare aktiv, Webhook ausgenommen

## 10. Betrieb

- **Überwachung:** Cloudflare-Logs und Fehlerquote, Stripe-Webhook-Zustellung
  (Stripe meldet fehlschlagende Endpunkte per E-Mail), Supabase-Auslastung.
  `/api/status` zeigt Wartung und Hinweise; eine einfache externe
  Erreichbarkeitsprüfung darauf ist sinnvoll.
- **Wartung:** In der Verwaltung lässt sich der Wartungsmodus einschalten.
  Er stoppt Käufe, nie Kündigungen oder das Kundenportal.
- **Sicherungen:** Supabase täglich bzw. PITR. Die Daten der Nutzer liegen
  bis zum Geräteabgleich auf ihren Geräten; die App erinnert an die Sicherung
  unter „Daten“.
- **Schlüsselwechsel:**
  - Signaturschlüssel: `npm run key:entitlements`, beide Werte tauschen, neu
    bauen. Alte Freischaltungen verfallen; Browser holen beim nächsten Öffnen
    eine neue.
  - Stripe: neuen Restricted oder Secret Key erzeugen, Secret tauschen, alten
    widerrufen. Webhook-Secret: im Endpunkt „Roll secret“, Secret tauschen.
  - Supabase service_role: im Dashboard neu erzeugen, Secret tauschen.
- **Updates:** Abhängigkeiten monatlich prüfen (`npm outdated`,
  `npm audit`), danach alle Tests.
- **Tarif- oder Preisänderung:** nur `src/lib/plans/config.ts`, bei Grenzen
  zusätzlich eine neue Migration für `plan_limits` (der Test
  `sql-limits.test.ts` erinnert daran), bei Preisen zusätzlich Stripe. Für
  bestehende Abos gelten Preisänderungen erst nach Ankündigung gemäß AGB.
