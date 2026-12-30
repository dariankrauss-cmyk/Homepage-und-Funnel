import { at, counter, expect, openDay, openPlanner, plus, ring, test, TODAY, visible } from "./fixtures";

test.beforeEach(async ({ page }) => openPlanner(page));

test("Fehler 2: zwölf schnelle Tipper kommen alle an", async ({ page }) => {
  for (let i = 0; i < 12; i++) await plus(page, "Offline-Akquise").click({ delay: 0 });
  await expect(counter(page, "Offline-Akquise")).toHaveText(/^12\s*\/\s*5$/);
});

test("Eingaben überstehen das Neuladen, auch ohne das Feld zu verlassen", async ({ page }) => {
  for (let i = 0; i < 3; i++) await plus(page, "Online-Akquise").click();
  await page.getByRole("button", { name: "Sport, offen" }).click();
  await page.getByRole("button", { name: "Termin Calls hinzufügen" }).click();
  const umsatz = page.getByRole("spinbutton", { name: "Umsatz (€)" });
  await umsatz.fill("1200");
  await page.getByRole("textbox", { name: "Tagesnotiz" }).fill("Rückruf am Montag");
  // sofort neu laden: weder die Notiz noch der Umsatz dürfen verloren gehen
  await page.reload();
  await expect(counter(page, "Online-Akquise")).toHaveText(/^3\s*\/\s*10$/);
  await expect(page.getByRole("button", { name: "Sport, erledigt" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("spinbutton", { name: "Termine Calls" })).toHaveValue("1");
  await expect(page.getByRole("spinbutton", { name: "Umsatz (€)" })).toHaveValue("1200");
  await expect(page.getByRole("textbox", { name: "Tagesnotiz" })).toHaveValue("Rückruf am Montag");
});

test("Fehler 1 und 2: Ein Feld, in dem du gerade schreibst, überschreibt kein anderer Tab", async ({ page, context }) => {
  const umsatz = page.getByRole("spinbutton", { name: "Umsatz (€)" });
  await umsatz.click();
  await umsatz.pressSequentially("45");
  const other = await context.newPage();
  await other.clock.setFixedTime(at(TODAY));
  await openPlanner(other);
  await plus(other, "Calls").click();
  // der erste Tab sieht die fremde Änderung, behält aber Fokus und Entwurf
  await expect(counter(page, "Calls")).toHaveText(/^1\s*\//);
  await expect(umsatz).toBeFocused();
  await expect(umsatz).toHaveValue("45");
  await umsatz.press("Enter");
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Umsatz (€)" })).toHaveValue("45");
  await expect(counter(page, "Calls")).toHaveText(/^1\s*\//);
  await other.close();
});

test("Fehler 3: Scheitert das Speichern, bleibt alles bedienbar und nichts geht verloren", async ({ page }) => {
  await page.evaluate(() => {
    const w = window as unknown as { full: boolean };
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (w.full) throw new DOMException("Speicher voll", "QuotaExceededError");
      return orig.call(this, k, v);
    };
    w.full = true;
  });
  for (let i = 0; i < 3; i++) await plus(page, "TTV").click();
  await expect(counter(page, "TTV")).toHaveText(/^3\s*\//);
  await expect(visible(page, "Nicht gespeichert")).toBeVisible();
  await expect(plus(page, "TTV")).toBeEnabled();
  await page.evaluate(() => {
    (window as unknown as { full: boolean }).full = false;
  });
  await plus(page, "TTV").click();
  // Die Warnung verschwindet; am Handy steht der Normalfall unter „Mehr“, am Rechner in der Seitenleiste.
  await expect(visible(page, "Nicht gespeichert")).toHaveCount(0);
  if (page.viewportSize()!.width > 900) await expect(visible(page, "Nur dieses Gerät")).toBeVisible();
  await page.reload();
  await expect(counter(page, "TTV")).toHaveText(/^4\s*\//);
});

test("Fehler 5: Ein neues Tagessoll verändert vergangene Tage nicht", async ({ page }) => {
  await page.getByRole("button", { name: "‹ Vortag" }).click();
  for (let i = 0; i < 3; i++) await plus(page, "Online-Akquise").click();
  const before = await ring(page).getAttribute("aria-label");
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const soll = page.getByRole("spinbutton", { name: "Tagessoll für Online-Akquise" });
  await soll.fill("3");
  await soll.press("Tab");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(counter(page, "Online-Akquise")).toHaveText(/^3\s*\/\s*10$/);
  await expect(ring(page)).toHaveAttribute("aria-label", before!);
  await page.getByRole("button", { name: "Heute" }).click();
  await expect(counter(page, "Online-Akquise")).toHaveText(/^0\s*\/\s*3$/);
});

test("Fehler 6: Ohne Ziele steht ein Strich statt 0 %", async ({ page }) => {
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const dialog = page.getByRole("dialog");
  const archive = dialog.getByRole("button", { name: / archivieren$/ });
  for (let guard = 0; (await archive.count()) && guard < 20; guard++) await archive.first().click();
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(ring(page)).toHaveAttribute("aria-label", "keine Daten");
  await expect(page.getByText("Keine Ziele an diesem Tag")).toBeVisible();
  await page.getByRole("link", { name: "Dashboard" }).click();
  // Kompaktansicht: das Lagebild-Widget und seine Details; Expertenansicht: die Kennzahl-Kachel.
  const glance = page.getByRole("region", { name: "Lagebild", exact: true });
  await expect(glance.locator(".gl-ring b")).toHaveText("–");
  await expect(glance.locator(".gl-c")).toHaveText("keine Ziele heute");
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  const stand = page.getByRole("dialog", { name: "Lagebild" }).getByRole("region", { name: "Stand" });
  await expect(stand.locator(".lv")).toHaveText("–");
  await expect(stand).toContainText("keine Ziele für heute");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  const hero = page.locator(".kpi.hero");
  await expect(hero.locator(".vl")).toHaveText("–");
  await expect(hero).toContainText("Keine Ziele für heute");
});

test("Ein Ruhetag zählt nicht und zeigt einen Strich", async ({ page }) => {
  await page.getByLabel("Ruhetag").check();
  await expect(ring(page)).toHaveAttribute("aria-label", "keine Daten");
  await page.getByRole("link", { name: "Dashboard" }).click();
  const glance = page.getByRole("region", { name: "Lagebild", exact: true });
  await expect(glance.locator(".gl-ring b")).toHaveText("–");
  await expect(glance.locator(".gl-c")).toHaveText("Ruhetag");
  await page.getByRole("button", { name: "Lagebild öffnen" }).click();
  const stand = page.getByRole("dialog", { name: "Lagebild" }).getByRole("region", { name: "Stand" });
  await expect(stand.locator(".lv")).toHaveText("Ruhetag");
  await expect(stand).toContainText("zählt nicht in die Quote");
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: "Expertenansicht" }).click();
  await expect(page.locator(".kpi.hero .vl")).toHaveText("–");
});

test("Termine werden je Kanal gezählt; größere Zahlen lassen sich eintippen", async ({ page }) => {
  await page.getByRole("button", { name: "Termin Online hinzufügen" }).click();
  await page.getByRole("button", { name: "Termin Online hinzufügen" }).click();
  await page.getByRole("button", { name: "Termin TTV hinzufügen" }).click();
  await page.getByRole("button", { name: "Termin Online abziehen" }).click();
  await expect(page.getByRole("spinbutton", { name: "Termine Online" })).toHaveValue("1");
  await expect(page.getByRole("spinbutton", { name: "Termine TTV" })).toHaveValue("1");
  const termine = page.getByRole("region", { name: "Termine" });
  await expect(termine.locator(".oc-sum")).toHaveText("2 gesamt");
  // Unter 0 geht es nicht: Minus ist bei 0 gesperrt.
  await expect(page.getByRole("button", { name: "Termin Calls abziehen" })).toBeDisabled();
  const offline = page.getByRole("spinbutton", { name: "Termine Offline" });
  await offline.fill("4");
  await offline.press("Enter");
  await expect(termine.locator(".oc-sum")).toHaveText("6 gesamt");
});

test("Rückmeldungen zählen je Tag und bleiben nach dem Neuladen", async ({ page }) => {
  const r = page.getByRole("spinbutton", { name: "Rückmeldungen" });
  await expect(r).toHaveValue("0");
  await expect(page.getByRole("button", { name: "Rückmeldungen abziehen" })).toBeDisabled();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Rückmeldungen hinzufügen" }).click();
  await page.getByRole("button", { name: "Rückmeldungen abziehen" }).click();
  await expect(r).toHaveValue("2");
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Rückmeldungen" })).toHaveValue("2");
  // Ein anderer Tag hat seine eigene Zahl.
  await openDay(page, "2026-12-01");
  await expect(page.getByRole("spinbutton", { name: "Rückmeldungen" })).toHaveValue("0");
});

test("Abschluss: Felder umbenennen, eigene anlegen und zählen, entfernen mit Rückgängig", async ({ page }) => {
  const closing = page.getByRole("region", { name: "Abschluss" });
  await expect(closing.locator(".ctile-l")).toHaveText(["Mandanten", "Vertriebspartner"]);
  await page.getByRole("button", { name: "Mandanten hinzufügen" }).click();

  await closing.getByRole("button", { name: "Begriffe anpassen" }).click();
  const dlg = page.getByRole("dialog", { name: "Begriffe für deine Abschlüsse" });
  await expect(dlg).toBeVisible();
  // Umbenennen: der Wert bleibt, nur der Name ändert sich.
  const f1 = dlg.getByRole("textbox", { name: "Feld 1", exact: true });
  await f1.fill("Kunden");
  await f1.press("Enter");
  // Ein Name gehört genau einem Feld: doppelt wird angezeigt und nicht übernommen.
  const f2 = dlg.getByRole("textbox", { name: "Feld 2", exact: true });
  await f2.fill("kunden");
  await expect(f2).toHaveAttribute("aria-invalid", "true");
  await expect(dlg).toContainText("„kunden“ hat schon ein anderes Feld.");
  await f2.press("Enter");
  await expect(f2).toHaveValue("Vertriebspartner");
  await expect(f2).not.toHaveAttribute("aria-invalid", "true");

  // Ein eigenes Feld aus den Vorschlägen und eins mit eigenem Namen
  await dlg.getByRole("button", { name: "Policen als Feld hinzufügen" }).click();
  await expect(dlg.getByRole("status")).toHaveText("„Policen“ steht jetzt in der Tagesplanung unter „Abschluss“.");
  const add = dlg.getByRole("textbox", { name: "Neues Feld" });
  await expect(add).toBeFocused();
  await add.fill("Baufinanzierungen");
  await add.press("Enter");
  await expect(dlg.getByRole("textbox", { name: "Eigenes Feld 2" })).toHaveValue("Baufinanzierungen");
  await expect(dlg.locator(".ct-count")).toHaveText("2 von 4");
  await expect(dlg.getByRole("button", { name: "Policen als Feld hinzufügen" })).toHaveCount(0);
  await dlg.getByRole("button", { name: "Fertig" }).click();
  await expect(dlg).toHaveCount(0);

  await expect(closing.locator(".ctile-l")).toHaveText(["Kunden", "Vertriebspartner", "Policen", "Baufinanzierungen"]);
  await expect(page.getByRole("spinbutton", { name: "Kunden" })).toHaveValue("1");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Policen hinzufügen" }).click();
  await expect(page.getByRole("spinbutton", { name: "Policen" })).toHaveValue("3");

  // Entfernen mit Rückgängig, danach entfernen und mit gleichem Namen zurückholen: die Werte sind noch da.
  await closing.getByRole("button", { name: "Begriffe anpassen" }).click();
  await dlg.getByRole("button", { name: "Policen entfernen" }).click();
  await expect(dlg.getByRole("status")).toContainText("„Policen“ entfernt. Die Werte bleiben gespeichert");
  await expect(dlg.getByRole("button", { name: "Rückgängig" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dlg.getByRole("status")).toHaveText("„Policen“ ist wieder da.");
  await expect(dlg.getByRole("textbox", { name: "Eigenes Feld 1" })).toHaveValue("Policen");
  await dlg.getByRole("button", { name: "Policen entfernen" }).click();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(closing.locator(".ctile-l")).toHaveText(["Kunden", "Vertriebspartner", "Baufinanzierungen"]);

  await closing.getByRole("button", { name: "Eigenes Feld" }).click();
  await expect(dlg.getByRole("textbox", { name: "Neues Feld" })).toBeFocused();
  await page.keyboard.type("policen");
  await page.keyboard.press("Enter");
  await expect(dlg.getByRole("status")).toHaveText("„policen“ ist wieder da, mit den Werten, die du schon gezählt hattest.");
  await dlg.getByRole("button", { name: "Fertig" }).click();
  await expect(page.getByRole("spinbutton", { name: "policen" })).toHaveValue("3");

  // Gespeichert auf dem Gerät und überall im Cockpit
  await page.reload();
  await expect(closing.locator(".ctile-l")).toHaveText(["Kunden", "Vertriebspartner", "Baufinanzierungen", "policen"]);
  // Ohne Monatsziel stehen die Felder offen da.
  await page.goto("/cockpit/ziele");
  await expect(page.getByRole("spinbutton", { name: "Monatsziel Kunden" })).toBeVisible();
});

test("Abschluss: Mit vier eigenen Feldern ist Schluss, leer heißt wieder der Name ab Werk", async ({ page }) => {
  const closing = page.getByRole("region", { name: "Abschluss" });
  await closing.getByRole("button", { name: "Begriffe anpassen" }).click();
  const dlg = page.getByRole("dialog", { name: "Begriffe für deine Abschlüsse" });
  for (const n of ["Kunden", "Verträge", "Policen", "Aufträge"]) await dlg.getByRole("button", { name: `${n} als Feld hinzufügen` }).click();
  await expect(dlg).toContainText("Alle 4 eigenen Felder sind belegt. Entferne eins, um ein neues anzulegen.");
  await expect(dlg.getByRole("textbox", { name: "Neues Feld" })).toHaveCount(0);
  await expect(dlg.getByRole("textbox", { name: "Eigenes Feld 4" })).toBeFocused();

  const f2 = dlg.getByRole("textbox", { name: "Feld 2", exact: true });
  await f2.fill("Partner");
  await f2.press("Enter");
  await f2.fill("");
  await f2.press("Enter");
  await expect(f2).toHaveValue("Vertriebspartner");
  await dlg.getByRole("button", { name: "Fertig" }).click();
  await expect(closing.locator(".ctile-l")).toHaveText(["Mandanten", "Vertriebspartner", "Kunden", "Verträge", "Policen", "Aufträge"]);
  await expect(closing.getByRole("button", { name: "Eigenes Feld" })).toHaveCount(0);
});

test("Begriffe: aus der Befehlspalette und in den Einstellungen", async ({ page }) => {
  await page.goto("/cockpit");
  const palette = page.getByRole("dialog", { name: "Befehlspalette" });
  // Das Kürzel greift, sobald die Seite bereit ist; ein zweiter Druck schadet nicht.
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 1000 });
  }).toPass();
  await palette.getByRole("combobox", { name: "Suchen oder Befehl eingeben" }).fill("Policen");
  await palette.getByRole("option", { name: /Begriffe für Abschlüsse anpassen/ }).click();
  await expect(page).toHaveURL(/\/cockpit\/tag$/);
  const dlg = page.getByRole("dialog", { name: "Begriffe für deine Abschlüsse" });
  await expect(dlg).toBeVisible();
  await page.keyboard.press("Escape");
  // Nach dem Schließen öffnet ihn ein Neuladen nicht wieder.
  await page.reload();
  await expect(page.getByRole("region", { name: "Abschluss" })).toBeVisible();
  await expect(dlg).toHaveCount(0);

  await page.goto("/cockpit/einstellungen#begriffe");
  const set = page.getByRole("region", { name: "Begriffe für Abschlüsse" });
  const f1 = set.getByRole("textbox", { name: "Feld 1", exact: true });
  await f1.fill("Neukunden");
  await f1.press("Enter");
  await page.goto("/cockpit/tag");
  await expect(page.getByRole("region", { name: "Abschluss" }).locator(".ctile-l")).toHaveText(["Neukunden", "Vertriebspartner"]);
});

test("Gesundheit und Entwicklung: eigene Felder direkt in der Planung anlegen, zählen und zurücknehmen", async ({ page }) => {
  const health = page.getByRole("group", { name: "Gesundheit", exact: true });
  const dev = page.getByRole("group", { name: "Entwicklung", exact: true });
  const addHealth = health.getByRole("button", { name: "Eigenes Feld unter Gesundheit hinzufügen" });
  await addHealth.click();
  const form = health.getByRole("form", { name: "Eigenes Feld unter Gesundheit" });
  const name = form.getByRole("textbox", { name: "Name" });
  const hint = form.locator(".own-hint");
  await expect(name).toBeFocused();

  // Doppelte Namen lehnt das Formular ab, gleich in welcher Schreibweise, und sagt, wo es den Namen gibt.
  await name.fill("sport");
  await expect(hint).toHaveText("„Sport“ steht schon unter Gesundheit.");
  await expect(form.getByRole("button", { name: "Hinzufügen", exact: true })).toBeDisabled();

  // Zum Abhaken: Name und Enter. Das Feld zählt ab heute zu den Tageszielen.
  await name.fill("Meditation");
  await expect(hint).toHaveText("Zum Abhaken, einmal am Tag.");
  await name.press("Enter");
  await expect(health.getByRole("status")).toContainText("„Meditation“ steht jetzt unter Gesundheit und zählt ab heute zu deinen Tageszielen.");
  await expect(health.getByRole("button", { name: "Meditation, offen" })).toBeVisible();
  await expect(page.getByText("0 von 9 Zielen")).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");

  // Zum Hochzählen: mit Tagesziel.
  await name.fill("Wasser (Gläser)");
  await form.getByRole("spinbutton", { name: "Tagesziel" }).fill("8");
  await expect(hint).toHaveText("Zum Hochzählen, Ziel 8 am Tag.");
  await form.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(counter(page, "Wasser (Gläser)")).toHaveText(/^0\s*\/\s*8$/);
  await plus(page, "Wasser (Gläser)").click();
  await expect(counter(page, "Wasser (Gläser)")).toHaveText(/^1\s*\/\s*8$/);

  // Rückgängig nimmt das Feld samt seinem Wert zurück.
  await health.getByRole("button", { name: "Rückgängig" }).click();
  await expect(health.getByRole("status")).toHaveText("„Wasser (Gläser)“ ist wieder entfernt.");
  await expect(page.locator(".trow", { hasText: "Wasser (Gläser)" })).toHaveCount(0);
  await expect(page.getByText("0 von 9 Zielen")).toBeVisible();

  // Vorschläge nennen nur freie Namen; Escape schließt und führt zurück zu „+ Eigenes Feld“.
  await expect(form.getByRole("button", { name: "Spaziergang unter Gesundheit hinzufügen" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Meditation unter Gesundheit hinzufügen" })).toHaveCount(0);
  await name.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(addHealth).toBeFocused();

  // Unter Entwicklung per Vorschlag.
  await dev.getByRole("button", { name: "Eigenes Feld unter Entwicklung hinzufügen" }).click();
  await dev.getByRole("button", { name: "Lesen unter Entwicklung hinzufügen" }).click();
  await expect(dev.getByRole("button", { name: "Lesen, offen" })).toBeVisible();
  await dev.getByRole("button", { name: "Fertig" }).click();
  await expect(dev.getByRole("form")).toHaveCount(0);

  await health.getByRole("button", { name: "Meditation, offen" }).click();
  await page.reload();
  await expect(health.getByRole("button", { name: "Meditation, erledigt" })).toHaveAttribute("aria-pressed", "true");
  await expect(dev.getByRole("button", { name: "Lesen, offen" })).toBeVisible();
  await expect(page.getByText("1 von 10 Zielen")).toBeVisible();

  // Neue Felder gelten ab heute: Der Vortag bleibt, wie er war, und bekommt kein „+ Eigenes Feld“.
  await page.getByRole("button", { name: "‹ Vortag" }).click();
  await expect(page.getByText("0 von 8 Zielen")).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Meditation|Lesen),/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Eigenes Feld unter/ })).toHaveCount(0);

  // Danach eine Aufgabe wie jede andere: unter „Aufgaben verwalten“ umbenennen.
  await page.getByRole("button", { name: "Heute" }).click();
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const dlg = page.getByRole("dialog", { name: "Aufgaben verwalten" });
  const rename = dlg.getByRole("textbox", { name: "Name der Aufgabe Meditation" });
  await rename.fill("Achtsamkeit");
  await rename.press("Tab");
  await dlg.getByRole("button", { name: "Schließen" }).click();
  await expect(health.getByRole("button", { name: "Achtsamkeit, erledigt" })).toBeVisible();
});

test("Eigene Felder: Eine archivierte Aufgabe gleichen Namens kommt mit ihrem Verlauf zurück", async ({ page }) => {
  // Am Vortag erledigt, heute archiviert.
  await page.getByRole("button", { name: "‹ Vortag" }).click();
  await page.getByRole("button", { name: "Weiterbildung, offen" }).click();
  await page.getByRole("button", { name: "Heute" }).click();
  await page.getByRole("button", { name: "Aufgaben verwalten" }).click();
  const dlg = page.getByRole("dialog", { name: "Aufgaben verwalten" });
  await dlg.getByRole("button", { name: "Weiterbildung archivieren" }).click();
  await dlg.getByRole("button", { name: "Schließen" }).click();
  const dev = page.getByRole("group", { name: "Entwicklung", exact: true });
  await expect(dev.getByRole("button", { name: /^Weiterbildung,/ })).toHaveCount(0);

  await dev.getByRole("button", { name: "Eigenes Feld unter Entwicklung hinzufügen" }).click();
  const name = dev.getByRole("textbox", { name: "Name" });
  await name.fill("weiterbildung");
  await name.press("Enter");
  await expect(dev.getByRole("status")).toContainText(
    "„weiterbildung“ ist wieder da und zählt ab heute zu deinen Tageszielen. Der frühere Verlauf bleibt erhalten.",
  );
  await expect(dev.getByRole("button", { name: "weiterbildung, offen" })).toBeVisible();
  // Rückgängig archiviert sie wieder.
  await dev.getByRole("button", { name: "Rückgängig" }).click();
  await expect(dev.getByRole("status")).toHaveText("„weiterbildung“ ist wieder archiviert.");
  await expect(dev.getByRole("button", { name: /^weiterbildung,/i })).toHaveCount(0);
  await expect(name).toBeFocused();
  await name.fill("Weiterbildung");
  await name.press("Enter");
  await expect(dev.getByRole("button", { name: "Weiterbildung, offen" })).toBeVisible();
  // Der Haken vom Vortag gehört weiter zu ihr.
  await page.getByRole("button", { name: "‹ Vortag" }).click();
  await expect(page.getByRole("button", { name: "Weiterbildung, erledigt" })).toBeVisible();
});

test("Ein anderer Tag lässt sich direkt wählen", async ({ page }) => {
  await openDay(page, "2026-11-23");
  await expect(page.getByText(/23\. November 2026/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Heute" })).toBeEnabled();
});
