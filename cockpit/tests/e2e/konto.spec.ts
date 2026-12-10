import type { Page } from "@playwright/test";
import { expect, overflowPx, smallTargets, test } from "./fixtures";
import { seed } from "./seed";

/** Überschriften der eingeblendeten Bereiche, in ihrer Reihenfolge. */
const shown = (page: Page) => page.locator(".pf-grid .ch h2");
const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const ALL_WIDGETS = ["kontakt", "beruf", "zulassung", "online", "ziele", "persoenlich", "notizen"];

/** Ein vollständig ausgefülltes Profil, wie die App es speichert. */
const FULL = {
  firstName: "Mara", lastName: "Beispiel", role: "Finanzberaterin", company: "Beispiel Finanz GmbH",
  email: "mara@beispiel.de", phone: "+49 221 123456", street: "Musterweg 1", zip: "50667", city: "Köln", website: "www.beispiel.de",
  position: "Senior Beraterin", since: "2021-03-15", leader: "Jonas Vogel", focus: "Altersvorsorge, Baufinanzierung",
  register: "D-ABCD-EFGHI-12", chamber: "IHK Köln", qualifications: "Fachwirtin für Finanzberatung (IHK)", permits: ["34d", "34f"],
  linkedin: "linkedin.com/in/mara-beispiel", instagram: "@mara.beispiel",
  why: "Finanzielle Freiheit für meine Familie.", vision: "Eigenes Büro mit drei Leuten.",
  birthday: "1990-05-12", about: "Ich erkläre Geld so, dass es verständlich wird.", interests: "Laufen, Lesen",
  notes: "Nur für mich.",
};

test("Profil: Visitenkarte und Bereiche ausfüllen, alles bleibt nach dem Neuladen", async ({ page }) => {
  await page.goto("/cockpit/konto");
  const card = page.getByRole("region", { name: "Visitenkarte" });
  await expect(card.getByRole("heading", { name: "Dein Profil" })).toBeVisible();
  await expect(card).toContainText("Nur für dich sichtbar, gespeichert in diesem Browser");

  // Leer stehen die Felder gleich offen und bleiben es beim Tippen.
  await expect(card.getByRole("button", { name: "Fertig: Visitenkarte" })).toHaveAttribute("aria-expanded", "true");
  await expect(card.locator(".pf-role")).toHaveText("Name, Tätigkeit und Unternehmen fehlen noch.");
  await card.getByLabel("Vorname").fill("Mara");
  await card.getByLabel("Nachname").fill("Beispiel");
  // Gespeichert wird beim Verlassen eines Felds; der Vorname steht schon, das Formular bleibt offen.
  await expect(card.getByRole("heading", { name: "Mara", exact: true })).toBeVisible();
  await expect(card.locator(".pf-role")).toHaveText("Tätigkeit und Unternehmen fehlen noch.");
  await card.getByLabel("Tätigkeit").fill("Finanzberaterin");
  await card.getByLabel("Unternehmen").fill("  Beispiel Finanz GmbH  ");
  await card.getByLabel("Unternehmen").press("Enter");
  await expect(card.getByRole("heading", { name: "Mara Beispiel" })).toBeVisible();
  await card.getByRole("button", { name: "Fertig: Visitenkarte" }).click();
  await expect(card.getByLabel("Vorname")).toHaveCount(0);
  await expect(card.locator(".pf-role")).toHaveText("Finanzberaterin · Beispiel Finanz GmbH");
  await expect(card.locator(".pf-avatar")).toHaveText("MB");

  // Ohne Vorlage vorgeschlagen: Kontakt, Beruf, Ziele. Der Rest wartet unter „Weitere Bereiche“.
  await expect(shown(page)).toHaveText(["Kontaktdaten", "Beruf und Karriere", "Ziele und Motivation"]);
  await expect(page.getByRole("group", { name: "Ausgeblendete Bereiche" }).getByRole("button"))
    .toHaveText([/Zulassungen/, /Online-Profile/, /Persönliches/, /Private Notizen/]);

  const contact = region(page, "Kontaktdaten");
  await expect(contact).toContainText("Noch leer: E-Mail, Telefon, Anschrift, Website.");
  await contact.getByRole("button", { name: "Ausfüllen: Kontaktdaten" }).click();
  await expect(contact.getByRole("button", { name: "Fertig: Kontaktdaten" })).toHaveAttribute("aria-expanded", "true");
  await contact.getByLabel("E-Mail").fill("mara@beispiel.de");
  await contact.getByLabel("Telefon").fill("+49 221 123456");
  await contact.getByLabel("Website").fill("www.beispiel.de");
  await contact.getByRole("button", { name: "Fertig: Kontaktdaten" }).click();
  await expect(contact.locator(".ch")).toContainText("3 Angaben");
  await expect(contact.getByRole("link", { name: "mara@beispiel.de" })).toHaveAttribute("href", "mailto:mara@beispiel.de");
  await expect(contact.getByRole("link", { name: "+49 221 123456" })).toHaveAttribute("href", "tel:+49221123456");
  const web = contact.getByRole("link", { name: "www.beispiel.de" });
  await expect(web).toHaveAttribute("href", "https://www.beispiel.de/");
  await expect(web).toHaveAttribute("rel", "noopener noreferrer");

  const job = region(page, "Beruf und Karriere");
  await job.getByRole("button", { name: "Ausfüllen: Beruf und Karriere" }).click();
  await job.getByLabel("Tätig seit").fill("2021-03-15");
  await job.getByRole("button", { name: "Fertig: Beruf und Karriere" }).click();
  await expect(job).toContainText("15. März 2021 · seit 5 Jahren");

  const goals = region(page, "Ziele und Motivation");
  await goals.getByRole("button", { name: "Ausfüllen: Ziele und Motivation" }).click();
  await goals.getByRole("textbox", { name: "Mein Warum" }).fill("Freiheit für meine Familie.\nUnd Zeit.");
  await goals.getByRole("button", { name: "Fertig: Ziele und Motivation" }).click();
  await expect(goals.locator(".pf-text")).toHaveText("Freiheit für meine Familie. Und Zeit.");

  await page.reload();
  await expect(card.getByRole("heading", { name: "Mara Beispiel" })).toBeVisible();
  // Ausgefüllt startet die Visitenkarte zugeklappt.
  await expect(card.getByRole("button", { name: "Bearbeiten: Visitenkarte" })).toHaveAttribute("aria-expanded", "false");
  await expect(contact.getByRole("link", { name: "mara@beispiel.de" })).toBeVisible();
  await expect(job).toContainText("seit 5 Jahren");
  // Zeilenumbrüche bleiben erhalten.
  expect(await goals.locator(".pf-text").textContent()).toBe("Freiheit für meine Familie.\nUnd Zeit.");
  // Gespeichert wird ohne Leerzeichen am Rand.
  await card.getByRole("button", { name: "Bearbeiten: Visitenkarte" }).click();
  await expect(card.getByLabel("Unternehmen")).toHaveValue("Beispiel Finanz GmbH");
});

test("Bereiche aus- und wieder einblenden: Angaben bleiben, der Fokus geht nicht verloren", async ({ page }) => {
  await seed(page, "/cockpit/konto", { profile: { email: "mara@beispiel.de", city: "Köln" } });
  const contact = region(page, "Kontaktdaten");
  await expect(contact.locator(".ch")).toContainText("2 Angaben");

  await page.getByRole("button", { name: "Kontaktdaten ausblenden" }).click();
  await expect(contact).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "ausgeblendet" }))
    .toContainText("„Kontaktdaten“ ausgeblendet, die Angaben bleiben gespeichert.");
  // Der Fokus landet auf „Wieder einblenden“; der Name sagt, welcher Bereich gemeint ist.
  await expect(page.getByRole("button", { name: "Wieder einblenden: Kontaktdaten" })).toBeFocused();
  await page.getByRole("button", { name: "Wieder einblenden: Kontaktdaten" }).click();
  await expect(contact.getByRole("link", { name: "mara@beispiel.de" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bearbeiten: Kontaktdaten" })).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "ausgeblendet" })).toHaveCount(0);

  // Ausgeblendet bleibt ausgeblendet, auch nach dem Neuladen. Der Knopf zeigt, dass Angaben darin stecken.
  await page.getByRole("button", { name: "Kontaktdaten ausblenden" }).click();
  await page.reload();
  await expect(page.getByRole("region", { name: "Visitenkarte" })).toBeVisible();
  await expect(contact).toHaveCount(0);
  await page.getByRole("group", { name: "Ausgeblendete Bereiche" }).getByRole("button", { name: "Kontaktdaten (2 Angaben) einblenden" }).click();
  await expect(contact).toContainText("Köln");
  await expect(page.getByRole("button", { name: "Bearbeiten: Kontaktdaten" })).toBeFocused();

  // Alles ausgeblendet: ein Hinweis statt einer leeren Fläche.
  for (const name of ["Kontaktdaten", "Beruf und Karriere", "Ziele und Motivation"]) {
    await page.getByRole("button", { name: `${name} ausblenden` }).click();
  }
  await expect(shown(page)).toHaveCount(0);
  await expect(page.getByText("Alle Bereiche sind ausgeblendet. Wähl unten, was du brauchst.")).toBeVisible();
});

test("„Bereiche anpassen“: wählen, sortieren und den Vorschlag wiederherstellen", async ({ page }) => {
  await seed(page, "/cockpit/konto", { profile: { register: "D-ABCD-EFGHI-12" } });
  await expect(shown(page)).toHaveText(["Kontaktdaten", "Beruf und Karriere", "Ziele und Motivation"]);

  await page.getByRole("button", { name: "Bereiche anpassen" }).click();
  const dialog = page.getByRole("dialog", { name: "Bereiche anpassen" });
  await expect(dialog.getByRole("button", { name: "Vorschlag wiederherstellen" })).toBeDisabled();
  // Auch ausgeblendete Bereiche zeigen, wie viele Angaben sie haben.
  await expect(dialog.locator("label", { hasText: "Zulassungen" })).toContainText("1 Angabe");
  const permits = dialog.getByRole("checkbox", { name: /^Zulassungen/ });
  await expect(permits).not.toBeChecked();
  await permits.check();
  await dialog.getByRole("button", { name: "Zulassungen nach oben" }).click();
  await dialog.getByRole("checkbox", { name: /^Beruf und Karriere/ }).uncheck();
  await dialog.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(shown(page)).toHaveText(["Kontaktdaten", "Zulassungen", "Ziele und Motivation"]);

  await page.reload();
  await expect(shown(page)).toHaveText(["Kontaktdaten", "Zulassungen", "Ziele und Motivation"]);

  await page.getByRole("button", { name: "Bereiche anpassen" }).click();
  const reset = dialog.getByRole("button", { name: "Vorschlag wiederherstellen" });
  await reset.click();
  await expect(reset).toBeDisabled();
  // Der gesperrte Knopf behält den Fokus nicht; er geht auf „Fertig“.
  await expect(dialog.getByRole("button", { name: "Fertig", exact: true })).toBeFocused();
  await dialog.getByRole("button", { name: "Fertig", exact: true }).click();
  await expect(shown(page)).toHaveText(["Kontaktdaten", "Beruf und Karriere", "Ziele und Motivation"]);
  // Die Angaben im wieder ausgeblendeten Bereich bleiben erhalten.
  await expect(page.getByRole("button", { name: "Zulassungen (1 Angabe) einblenden" })).toBeVisible();
});

test("Vorlage Finanzberatung zeigt Zulassungen; Erlaubnisse als Schalter, Links nur, wenn sie sicher sind", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("cockpit-prefs")) localStorage.setItem("cockpit-prefs", JSON.stringify({ template: "finanzberater" }));
  });
  await page.goto("/cockpit/konto");
  await expect(shown(page)).toHaveText(["Kontaktdaten", "Beruf und Karriere", "Zulassungen", "Ziele und Motivation"]);

  const permits = region(page, "Zulassungen");
  await permits.getByRole("button", { name: "Ausfüllen: Zulassungen" }).click();
  const choice = permits.getByRole("group", { name: "Erlaubnisse" });
  const p34d = choice.getByRole("button", { name: "§ 34d GewO Versicherungen" });
  await expect(p34d).toHaveAttribute("aria-pressed", "false");
  await p34d.click();
  await expect(p34d).toHaveAttribute("aria-pressed", "true");
  await choice.getByRole("button", { name: "§ 34f GewO Finanzanlagen" }).click();
  await permits.getByLabel("Registrierungsnummer im Vermittlerregister").fill("D-ABCD-EFGHI-12");
  await permits.getByRole("button", { name: "Fertig: Zulassungen" }).click();
  await expect(permits.getByRole("listitem")).toHaveText(["§ 34d GewO Versicherungen", "§ 34f GewO Finanzanlagen"]);
  await expect(permits.locator(".ch")).toContainText("2 Angaben");

  await page.getByRole("button", { name: "Online-Profile einblenden" }).click();
  const online = region(page, "Online-Profile");
  await online.getByRole("button", { name: "Ausfüllen: Online-Profile" }).click();
  await online.getByLabel("Instagram").fill("mara.beispiel");
  await online.getByLabel("LinkedIn").fill("javascript:alert(1)");
  await online.getByRole("button", { name: "Fertig: Online-Profile" }).click();
  await expect(online.getByRole("link", { name: "mara.beispiel" })).toHaveAttribute("href", "https://www.instagram.com/mara.beispiel");
  // Was keine sichere Adresse ist, bleibt Text.
  await expect(online).toContainText("javascript:alert(1)");
  await expect(online.getByRole("link")).toHaveCount(1);
});

test("Profil steckt im Export und kommt mit einer Sicherung zurück", async ({ page }) => {
  await seed(page, "/cockpit/konto", { profile: { firstName: "Mara", lastName: "Beispiel", email: "mara@beispiel.de" } });
  await expect(page.getByRole("region", { name: "Visitenkarte" }).getByRole("heading", { name: "Mara Beispiel" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Alle Daten exportieren (JSON)" }).click();
  const file = await download;
  const saved = JSON.parse(Buffer.concat(await (await file.createReadStream()).toArray()).toString("utf8"));
  expect(saved.profile).toEqual({ firstName: "Mara", lastName: "Beispiel", email: "mara@beispiel.de" });
  await expect(page.getByRole("status").filter({ hasText: "Export gespeichert" })).toContainText("dein Profil");

  // Eine Sicherung mit neuen Angaben ergänzt das Profil je Feld.
  saved.profile = { city: "Köln" };
  await page.goto("/cockpit/daten");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Sicherung wählen" }).click();
  await (await chooser).setFiles({ name: "sicherung.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(saved)) });
  await expect(page.getByRole("status")).toContainText("1 Profilangabe");

  await page.goto("/cockpit/konto");
  const contact = region(page, "Kontaktdaten");
  await expect(contact.locator(".ch")).toContainText("2 Angaben");
  await expect(contact).toContainText("Köln");
  await expect(contact.getByRole("link", { name: "mara@beispiel.de" })).toBeVisible();
});

test("Handy: volles Profil mit allen Bereichen passt auf 390 px, auch beim Bearbeiten", async ({ page, isMobile }) => {
  test.skip(!isMobile, "nur auf dem Handy");
  await page.addInitScript((ids) => {
    if (!localStorage.getItem("cockpit-prefs")) localStorage.setItem("cockpit-prefs", JSON.stringify({ profileWidgets: ids.map((id) => ({ id, hidden: false })) }));
  }, ALL_WIDGETS);
  await seed(page, "/cockpit/konto", { profile: FULL });
  await expect(shown(page)).toHaveCount(7);
  await expect(page.getByRole("group", { name: "Ausgeblendete Bereiche" })).toHaveCount(0);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);

  const edit = page.getByRole("button", { name: /^Bearbeiten: / });
  await expect(edit).toHaveCount(8);
  while (await edit.count()) await edit.first().click();
  await expect(page.getByRole("button", { name: /^Fertig: / })).toHaveCount(8);
  expect(await overflowPx(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
});
