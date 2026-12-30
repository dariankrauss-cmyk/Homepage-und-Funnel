import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/** Ein vollständiger Kontakt der früheren Namensliste, wie die App ihn weiter speichert. */
export function contact(name: string, o: Record<string, unknown> = {}) {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]/g, "-"), name, reach: "", potential: "offen", proximity: "",
    priority: "mittel", status: "neu", maxStage: 0, lastContact: "", nextStep: "", followUp: "", note: "",
    age: "", job: "", income: "", topPartner: false, topClient: false, firstContact: "", wonAt: "", history: [],
    createdAt: 1, ...o,
  };
}

export interface Seed {
  days?: Record<string, Record<string, unknown>>;
  contacts?: ReturnType<typeof contact>[];
  goals?: Record<string, Record<string, number>>;
  reflections?: Record<string, string>;
  profile?: Record<string, unknown>;
  /** Eigene Begriffe und Felder im Bereich „Abschluss“ */
  closing?: { names?: Record<string, string>; extra?: { id: string; name: string }[]; removed?: { id: string; name: string }[] };
}

/** Öffnet path, legt Daten direkt im Gerätespeicher ab und lädt neu. */
export async function seed(page: Page, path: string, data: Seed) {
  await page.goto(path);
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
  await page.evaluate((d) => {
    const o = JSON.parse(localStorage.getItem("cockpit-v1")!);
    Object.assign(o.data, d);
    localStorage.setItem("cockpit-v1", JSON.stringify(o));
  }, data);
  await page.reload();
  await expect(page.getByText("Lade deine Daten…")).toHaveCount(0);
}
