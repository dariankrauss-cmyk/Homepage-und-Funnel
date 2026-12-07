/**
 * Ersatz für next/navigation in der Vorschau auf claude.ai. Dort gibt es keine
 * Pfade, nur einen schlichten #name in der Adresse.
 */
import { useSyncExternalStore } from "react";

const BY_HASH: Record<string, string> = {
  "#dashboard": "/cockpit",
  "#tag": "/cockpit/tag",
  "#npl": "/cockpit/npl",
  "#auswertung": "/cockpit/auswertung",
  "#ziele": "/cockpit/ziele",
  "#daten": "/cockpit/daten",
};

export function toHash(href: string): string {
  const hit = Object.entries(BY_HASH).find(([, path]) => path === href);
  return hit ? hit[0] : href;
}

const current = (): string => BY_HASH[location.hash] ?? "/cockpit";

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
      scrollTo(0, 0);
    },
  };
}
