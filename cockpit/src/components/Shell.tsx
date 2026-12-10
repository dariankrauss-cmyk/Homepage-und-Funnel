"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { useBrand } from "@/lib/design/brand";
import { initLook, toggleMode } from "@/lib/design/look";
import { PLANS } from "@/lib/plans/config";
import { hasFeature } from "@/lib/plans/entitlements";
import { accessTokenStale, PLAN_SOURCE, useAccess } from "@/lib/plans/client";
import { refreshMe } from "@/lib/account/api";
import { GO, isTyping } from "@/lib/shortcuts";
import { useStore } from "@/lib/store/hooks";
import { toggleView, usePrefs } from "@/lib/store/prefs";
import { useSession } from "@/lib/account/session";
import { CommandPalette, openPalette } from "./CommandPalette";
import { GROUPS, navFor, visibleNav, type NavItem } from "./nav";
import { SHOW_DEMO_PAGES } from "./plan/TestTools";
import { ShortcutHelp } from "./settings/sections";
import { LegalLinks } from "./LegalLinks";
import { StatusBanner } from "./StatusBanner";

function Logo() {
  return (
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" className="mk">
      <rect width="28" height="28" rx="8" fill="var(--ink)" />
      <rect x="6" y="15" width="3.6" height="7" rx="1.4" fill="var(--teal)" />
      <rect x="12.2" y="11" width="3.6" height="11" rx="1.4" fill="var(--teal)" />
      <rect x="18.4" y="7" width="3.6" height="15" rx="1.4" fill="var(--gold)" />
    </svg>
  );
}

/** Firmenname und Logo, wenn freigeschaltet und gesetzt; sonst die Produktmarke. */
function BrandMark() {
  const brand = useBrand();
  const access = useAccess();
  const own = access && hasFeature(access.ent, "branding.custom") && (brand.name || brand.logo);
  if (own) {
    return (
      <div className="logo">
        {brand.logo
          ? <img src={brand.logo} alt="" width={28} height={28} className="mk own" />
          : <span className="mk own-txt" aria-hidden="true">{brand.name.slice(0, 2).toUpperCase()}</span>}
        <div>
          <b>{brand.name || BRAND.name}</b>
          <span>mit {BRAND.name}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="logo">
      <Logo />
      <div>
        <b>{BRAND.name}</b>
        <span>{BRAND.sub}</span>
      </div>
    </div>
  );
}

/**
 * Am Handy steht in der Kopfzeile nur eine Speicherwarnung; der Normalfall
 * („Nur dieses Gerät“) steht unter „Mehr“, damit der Seitentitel Platz hat.
 */
function StorageAlert() {
  const s = useStore();
  if (!s?.saveFailed) return null;
  return <span className="mobile-only"><StorageChip /></span>;
}

function StorageChip() {
  const s = useStore();
  const session = useSession();
  if (!s) return <span className="chip" data-s="wait"><span className="dot" />lädt…</span>;
  if (s.saveFailed) {
    return (
      <span className="chip" data-s="error" title="Der Browser verweigert das Speichern. Deine Eingaben gelten nur, solange dieser Tab offen ist. Sichere sie unter Daten.">
        <span className="dot" />Nicht gespeichert
      </span>
    );
  }
  if (session) {
    return (
      <span className="chip" data-s="local" title="Angemeldet. Der Geräteabgleich ist noch nicht aktiv: Deine Daten liegen weiter nur in diesem Browser.">
        <span className="dot" />Angemeldet · nur dieses Gerät
      </span>
    );
  }
  return (
    <span className="chip" data-s="local" title="Noch keine Anmeldung: Deine Daten liegen nur in diesem Browser. Sichere sie regelmäßig unter Daten.">
      <span className="dot" />Nur dieses Gerät
    </span>
  );
}

function PlanChip() {
  const a = useAccess();
  if (!a) return null;
  const label = a.source === "beta" ? "Vorabversion" : a.source === "test" ? `Test: ${PLANS[a.ent.plan].name}` : PLANS[a.ent.plan].name;
  return (
    <Link href="/cockpit/tarif" className={`plan-chip src-${a.source}`} title={a.note}>
      {label}
    </Link>
  );
}

function NavLink({ n, path, onClick }: { n: NavItem; path: string; onClick?: () => void }) {
  return (
    <Link
      href={n.href} className={n.short ? "nv has-short" : "nv"} aria-label={n.name}
      aria-current={n.href === path ? "page" : undefined} onClick={onClick}
    >
      <span className="ic">{n.icon}</span>
      <span className="nv-l">{n.name}</span>
      {n.short && <span className="nv-s" aria-hidden="true">{n.short}</span>}
    </Link>
  );
}

const MODE_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M9 2a7 7 0 0 1 0 14z" fill="currentColor" />
  </svg>
);

const MORE_ICON = (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    {[4, 9, 14].map((x) => <circle key={x} cx={x} cy="9" r="1.6" fill="currentColor" />)}
  </svg>
);

function MoreSheet({ items, path, onClose }: { items: NavItem[]; path: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="dlg sheet" aria-label="Weitere Bereiche" onClose={onClose}>
      <div className="sheet-grip" aria-hidden="true" />
      <nav aria-label="Weitere Bereiche" className="sheet-nav">
        {items.map((n) => <NavLink key={n.href} n={n} path={path} onClick={close} />)}
        <button type="button" className="nv" onClick={() => { close(); openPalette(); }}>
          <span className="ic"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M12 12l3.6 3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
          <span className="nv-l">Suchen</span>
        </button>
        <button type="button" className="nv" onClick={toggleMode} aria-label="Hell oder dunkel umschalten">
          <span className="ic">{MODE_ICON}</span>
          <span className="nv-l">Hell / dunkel</span>
        </button>
      </nav>
      <div className="sheet-f">
        <StorageChip />
        <PlanChip />
      </div>
      <LegalLinks className="sheet-legal" />
    </dialog>
  );
}

/**
 * Kompakt oder Experte: Kompakt zeigt Kennzahlen, Erkenntnisse und Empfehlungen,
 * Experte zusätzlich Tabellen, Rechenwege und Detailkacheln. Der Zustand steht
 * als Schalterstellung und als Text da, nicht nur als Farbe.
 */
function ViewSwitch({ expert }: { expert: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={expert} className="viewsw" onClick={toggleView}
      aria-label="Expertenansicht" title="Expertenansicht: alle Tabellen, Rechenwege und Detailkacheln (Taste E)"
    >
      <span className="viewsw-t" aria-hidden="true"><i /></span>
      <span className="viewsw-l" aria-hidden="true">Expertenansicht</span>
    </button>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const raw = usePathname();
  const path = raw.replace(/\/$/, "") || "/cockpit";
  const router = useRouter();
  const current = navFor(path);
  const p = usePrefs();
  const session = useSession();
  const isAdmin = Boolean(session?.admin);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [more, setMore] = useState(false);
  const visible = visibleNav(isAdmin, SHOW_DEMO_PAGES);
  const moreItems = visible.filter((n) => !n.bar);
  const moreActive = moreItems.some((n) => n.href === path);

  useEffect(() => {
    initLook();
  }, []);

  // Die Ansicht wirkt über ein Attribut am Wurzelelement: CSS blendet
  // Erklärungen (.x-detail) in der Kompaktansicht aus, ohne dass jede
  // Komponente danach fragt.
  useEffect(() => {
    document.documentElement.dataset.view = p.view;
  }, [p.view]);

  // Freischaltungen aktuell halten: Beim Öffnen höchstens alle zwölf Stunden
  // einen frisch signierten Token holen, damit ein Abo nie still auf FREE fällt.
  const userId = session?.user.id;
  useEffect(() => {
    if (PLAN_SOURCE !== "server" || !userId || !accessTokenStale()) return;
    void refreshMe().catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    const onOpen = () => setPalette(true);
    window.addEventListener("cockpit:palette", onOpen);
    return () => window.removeEventListener("cockpit:palette", onOpen);
  }, []);

  // Tastenkürzel: Strg/⌘ K immer, alles andere nur außerhalb von Feldern.
  const pending = useRef<{ key: string; at: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
        return;
      }
      if (!p.shortcuts || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      const k = e.key;
      const g = pending.current;
      if (g && g.key === "g" && Date.now() - g.at < 1200) {
        pending.current = null;
        const hit = GO.find((x) => x.keys[1].toLowerCase() === k.toLowerCase());
        if (hit?.href) {
          e.preventDefault();
          router.push(hit.href);
        }
        return;
      }
      if (k === "g" || k === "G") pending.current = { key: "g", at: Date.now() };
      else if (k === "/") { e.preventDefault(); setPalette(true); }
      else if (k === "?") { e.preventDefault(); setHelp(true); }
      else if (k === "D" && e.shiftKey) { e.preventDefault(); toggleMode(); }
      else if (k === "n" || k === "N") { e.preventDefault(); router.push("/cockpit/npl?neu=1"); }
      else if (k === "e" || k === "E") { e.preventDefault(); toggleView(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.shortcuts, router]);

  return (
    <div className="app">
      <a className="skip" href="#inhalt">Zum Inhalt springen</a>
      <nav className="rail" aria-label="Bereiche">
        <BrandMark />
        <button type="button" className="search-btn" onClick={() => setPalette(true)}>
          <svg width="15" height="15" viewBox="0 0 18 18" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.7" /><path d="M12 12l3.6 3.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
          <span>Suchen</span>
          <kbd>Strg K</kbd>
        </button>
        {(Object.keys(GROUPS) as NavItem["group"][]).map((g) => (
          <div key={g} className="nv-grp" role="group" aria-label={GROUPS[g]}>
            <span className="nv-gh" aria-hidden="true">{GROUPS[g]}</span>
            {visible.filter((n) => n.group === g).map((n) => (
              <span key={n.href} className={n.bar ? "nv-w" : "nv-w desk"}><NavLink n={n} path={path} /></span>
            ))}
          </div>
        ))}
        <button type="button" className={`nv more-btn${moreActive ? " on" : ""}`} aria-label="Mehr" aria-haspopup="dialog" onClick={() => setMore(true)}>
          <span className="ic">{MORE_ICON}</span>
          <span className="nv-l">Mehr</span>
        </button>
        <div className="rail-f">
          <PlanChip />
          <StorageChip />
          <button type="button" className="btn sec sm" onClick={toggleMode}>Hell / dunkel</button>
          <LegalLinks />
        </div>
      </nav>
      <div className="main">
        <header className="bar">
          <h1>{current.title}</h1>
          <ViewSwitch expert={p.view === "expert"} />
          <StorageAlert />
          <button type="button" className="btn sec sm mobile-only" onClick={() => setPalette(true)} aria-label="Suchen">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 12l3.6 3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </header>
        <StatusBanner />
        <main className="page" id="inhalt" tabIndex={-1}>
          <div key={path} className="page-in">{children}</div>
        </main>
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} isAdmin={isAdmin} onHelp={() => setHelp(true)} />}
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      {more && <MoreSheet items={moreItems} path={path} onClose={() => setMore(false)} />}
    </div>
  );
}
