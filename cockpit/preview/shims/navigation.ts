/**
 * Ersatz für next/navigation in der Vorschau auf claude.ai. Dort gibt es keine
 * Pfade, nur einen schlichten #name in der Adresse. Abfrageparameter hängen
 * am #name (#tarif?plan=plus); Sprungmarken (#dashboard) scrollen nach dem Wechsel.
 */
import { useSyncExternalStore } from "react";

/** Jede Seite der App braucht hier einen #namen (navigation.test.ts prüft das). */
export const BY_HASH: Record<string, string> = {
  "#dashboard": "/cockpit",
  "#tag": "/cockpit/tag",
  "#npl": "/cockpit/npl",
  "#auswertung": "/cockpit/auswertung",
  "#berichte": "/cockpit/berichte",
  "#ziele": "/cockpit/ziele",
  "#daten": "/cockpit/daten",
  "#einstellungen": "/cockpit/einstellungen",
  "#tarif": "/cockpit/tarif",
  "#konto": "/cockpit/konto",
  "#website": "/cockpit/website",
  "#admin": "/cockpit/admin",
};

/** Zerlegt /pfad?abfrage#marke. */
function split(href: string) {
  const [rest, frag = ""] = href.split("#");
  const [path, query = ""] = rest.split("?");
  return { path, query, frag };
}

export function toHash(href: string): string {
  const { path, query } = split(href);
  const hit = Object.entries(BY_HASH).find(([, p]) => p === path);
  if (!hit) return href;
  return query ? `${hit[0]}?${query}` : hit[0];
}

/** Nach dem Seitenwechsel zur Sprungmarke scrollen, falls es eine gibt. */
export function scrollToFragment(href: string) {
  const { frag } = split(href);
  if (!frag) return void scrollTo(0, 0);
  setTimeout(() => document.getElementById(frag)?.scrollIntoView({ block: "start" }), 60);
}

const current = (): string => BY_HASH[location.hash.split("?")[0]] ?? "/cockpit";

function subscribe(cb: () => void): () => void {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, current, () => "/cockpit");
}

export function useRouter() {
  return {
    push: (href: string) => {
      location.hash = toHash(href);
      scrollToFragment(href);
    },
  };
}
