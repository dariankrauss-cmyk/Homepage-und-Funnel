import type { ReactElement } from "react";

export interface NavItem {
  href: string;
  name: string;
  /** Kurzer Name für die Leiste am Handy */
  short?: string;
  title: string;
  group: "work" | "review" | "account";
  /** In der Handy-Leiste direkt, sonst unter „Mehr“ */
  bar?: boolean;
  /** Suchbegriffe für die Befehlspalette */
  terms?: string;
  icon: ReactElement;
  /** Nur sichtbar, wenn erfüllt (z. B. Admin) */
  hiddenUnless?: "admin";
  /** Im Testmodus trotzdem sichtbar, weil die Seite dort Beispieldaten zeigen kann */
  demo?: boolean;
}

const I = (d: ReactElement) => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">{d}</svg>
);
const S = { stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const NAV: NavItem[] = [
  {
    href: "/cockpit", name: "Dashboard", short: "Start", title: "Dashboard", group: "work", bar: true, terms: "start übersicht kacheln",
    icon: I(<>
      <rect x="2" y="2" width="6.2" height="7.6" rx="1.8" {...S} />
      <rect x="2" y="11.8" width="6.2" height="4.2" rx="1.6" {...S} />
      <rect x="9.8" y="2" width="6.2" height="4.2" rx="1.6" {...S} />
      <rect x="9.8" y="8.4" width="6.2" height="7.6" rx="1.8" {...S} />
    </>),
  },
  {
    href: "/cockpit/tag", name: "Tagesplanung", short: "Planung", title: "Tagesplanung", group: "work", bar: true, terms: "heute aufgaben zählen tag",
    icon: I(<>
      <rect x="2.4" y="3.4" width="13.2" height="12.2" rx="2.2" {...S} />
      <path d="M2.4 7.2h13.2M6 2.2v2.4M12 2.2v2.4" {...S} />
      <path d="M6 11.4l1.6 1.6 3.4-3.4" {...S} strokeWidth={1.6} />
    </>),
  },
  {
    href: "/cockpit/npl", name: "NPL", title: "Namensliste (NPL)", group: "work", bar: true, terms: "kontakte namensliste crm wiedervorlage",
    icon: I(<>
      <circle cx="6.8" cy="6.2" r="2.7" {...S} />
      <path d="M2.2 15.2c0-2.4 2-4 4.6-4s4.6 1.6 4.6 4" {...S} />
      <path d="M13.2 6.2h3M13.2 9.4h3" {...S} />
    </>),
  },
  {
    href: "/cockpit/auswertung", name: "Analyse", title: "Analyse", group: "review", bar: true, terms: "auswertung analytics statistik quoten trichter kanäle diagramme umsatz soll ist",
    icon: I(<>
      <path d="M2.6 15.2V2.8M2.6 15.2h12.8" {...S} />
      <path d="M5.6 12.2V9M9 12.2V5.6M12.4 12.2V7.4" {...S} strokeWidth={2} />
    </>),
  },
  {
    href: "/cockpit/berichte", name: "Berichte", title: "Briefing und Berichte", group: "review", terms: "briefing wochenbericht monatsbericht pdf csv export",
    icon: I(<>
      <path d="M4 2.4h7l3 3v10.2H4z" {...S} />
      <path d="M11 2.4v3h3M6.4 9h5.2M6.4 12h3.6" {...S} />
    </>),
  },
  {
    href: "/cockpit/ziele", name: "Ziele", title: "Ziele und Reflexion", group: "review", terms: "ziele zielrechner prognose reflexion monat",
    icon: I(<>
      <circle cx="9" cy="9" r="6.6" {...S} />
      <circle cx="9" cy="9" r="3.3" {...S} />
      <circle cx="9" cy="9" r="1" fill="currentColor" />
    </>),
  },
  {
    href: "/cockpit/daten", name: "Daten", title: "Daten, Sicherung und Übernahme", group: "account", terms: "sicherung backup import export übernahme",
    icon: I(<>
      <ellipse cx="9" cy="4.4" rx="6" ry="2.2" {...S} />
      <path d="M3 4.4v9.2c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V4.4M3 9c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2" {...S} />
    </>),
  },
  {
    href: "/cockpit/einstellungen", name: "Einstellungen", title: "Einstellungen", group: "account", terms: "darstellung farbwelt theme dunkel hell logo vorlage dashboard schrift",
    icon: I(<>
      <circle cx="9" cy="9" r="2.4" {...S} />
      <path d="M9 1.8v2M9 14.2v2M1.8 9h2M14.2 9h2M3.9 3.9l1.4 1.4M12.7 12.7l1.4 1.4M3.9 14.1l1.4-1.4M12.7 5.3l1.4-1.4" {...S} />
    </>),
  },
  {
    href: "/cockpit/tarif", name: "Tarif", title: "Tarif und Abo", group: "account", terms: "abo upgrade preise plus premium rechnung",
    icon: I(<>
      <path d="M2.6 6.2l3.2 2.6L9 3.4l3.2 5.4 3.2-2.6-1.4 8.2H4z" {...S} />
    </>),
  },
  {
    href: "/cockpit/konto", name: "Konto", title: "Konto", group: "account", terms: "anmelden login registrieren passwort profil persönliche daten kontaktdaten visitenkarte konto löschen",
    icon: I(<>
      <circle cx="9" cy="6.4" r="3" {...S} />
      <path d="M3.2 15.6c.6-2.8 3-4.4 5.8-4.4s5.2 1.6 5.8 4.4" {...S} />
    </>),
  },
  {
    href: "/cockpit/website", name: "Website", title: "Website-Statistik", group: "account", hiddenUnless: "admin", demo: true,
    terms: "website homepage besucher besuche seitenaufrufe funnel trichter kalender quellen kampagnen statistik anfragen",
    icon: I(<>
      <circle cx="9" cy="9" r="6.8" {...S} />
      <path d="M2.2 9h13.6M9 2.2c1.8 1.9 2.8 4.2 2.8 6.8s-1 4.9-2.8 6.8C7.2 13.9 6.2 11.6 6.2 9S7.2 4.1 9 2.2z" {...S} />
    </>),
  },
  {
    href: "/cockpit/admin", name: "Admin", title: "Administration", group: "account", terms: "admin nutzer mrr freischaltung", hiddenUnless: "admin",
    icon: I(<>
      <path d="M9 1.8l6 2.4v4.2c0 3.6-2.6 6.4-6 7.8-3.4-1.4-6-4.2-6-7.8V4.2z" {...S} />
      <path d="M6.4 9l1.8 1.8 3.4-3.6" {...S} />
    </>),
  },
];

export const GROUPS: Record<NavItem["group"], string> = { work: "Arbeiten", review: "Auswerten", account: "Konto und Daten" };

/**
 * Bereiche, die jemand in Navigation und Befehlspalette sieht. Admin-Seiten nur
 * für Admins (geprüft wird beim Laden auf dem Server); im Testmodus auch Seiten,
 * die Beispieldaten zeigen können.
 */
export function visibleNav(isAdmin: boolean, demoPages: boolean): NavItem[] {
  return NAV.filter((n) => !n.hiddenUnless || isAdmin || (demoPages && n.demo));
}

export function navFor(path: string): NavItem {
  const clean = path.replace(/\/$/, "") || "/cockpit";
  return NAV.find((n) => n.href === clean) ?? NAV[0];
}
