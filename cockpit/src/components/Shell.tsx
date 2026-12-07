"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { useStore } from "@/lib/store/hooks";

const NAV = [
  {
    href: "/cockpit",
    name: "Dashboard",
    title: "Dashboard",
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="6.2" height="7.6" rx="1.8" stroke="currentColor" strokeWidth="1.5" />
        <rect x="2" y="11.8" width="6.2" height="4.2" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
        <rect x="9.8" y="2" width="6.2" height="4.2" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
        <rect x="9.8" y="8.4" width="6.2" height="7.6" rx="1.8" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    href: "/cockpit/tag",
    name: "Tagesplanung",
    short: "Planung",
    title: "Tagesplanung",
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <rect x="2.4" y="3.4" width="13.2" height="12.2" rx="2.2" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2.4 7.2h13.2M6 2.2v2.4M12 2.2v2.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M6 11.4l1.6 1.6 3.4-3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: "/cockpit/npl",
    name: "NPL",
    title: "Namensliste (NPL)",
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="6.8" cy="6.2" r="2.7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2.2 15.2c0-2.4 2-4 4.6-4s4.6 1.6 4.6 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M13.2 6.2h3M13.2 9.4h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: "/cockpit/auswertung",
    name: "Auswertung",
    short: "Analyse",
    title: "Auswertung",
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M2.6 15.2V2.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M2.6 15.2h12.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M5.6 12.2V9M9 12.2V5.6M12.4 12.2V7.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    href: "/cockpit/ziele",
    name: "Ziele",
    title: "Ziele und Reflexion",
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <circle cx="9" cy="9" r="6.6" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="9" cy="9" r="3.3" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="9" cy="9" r="1" fill="currentColor" />
      </svg>
    ),
  },
  {
    href: "/cockpit/daten",
    name: "Daten",
    title: "Daten, Sicherung und Übernahme",
    icon: (
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <ellipse cx="9" cy="4.4" rx="6" ry="2.2" stroke="currentColor" strokeWidth="1.5" />
        <path d="M3 4.4v9.2c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V4.4M3 9c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
];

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

function toggleTheme() {
  const root = document.documentElement;
  const cur = root.getAttribute("data-theme");
  const dark = cur ? cur === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  root.setAttribute("data-theme", next);
  try {
    localStorage.setItem("cockpit-theme", next);
  } catch {
    /* Ohne Speicher gilt die Wahl nur für diese Sitzung. */
  }
}

function StorageChip() {
  const s = useStore();
  if (!s) return <span className="chip" data-s="wait"><span className="dot" />lädt…</span>;
  if (s.saveFailed) {
    return (
      <span className="chip" data-s="error" title="Der Browser verweigert das Speichern. Deine Eingaben gelten nur, solange dieser Tab offen ist. Sichere sie unter Daten.">
        <span className="dot" />Nicht gespeichert
      </span>
    );
  }
  return (
    <span className="chip" data-s="local" title="Noch keine Anmeldung: Deine Daten liegen nur in diesem Browser. Sichere sie regelmäßig unter Daten.">
      <span className="dot" />Nur dieses Gerät
    </span>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const current = NAV.find((n) => n.href === path) ?? NAV[0];
  return (
    <div className="app">
      <nav className="rail" aria-label="Bereiche">
        <div className="logo">
          <Logo />
          <div>
            <b>{BRAND.name}</b>
            <span>{BRAND.sub}</span>
          </div>
        </div>
        {NAV.map((n) => (
          <Link
            key={n.href} href={n.href} className={"short" in n ? "nv has-short" : "nv"} aria-label={n.name}
            aria-current={n.href === path ? "page" : undefined}
          >
            <span className="ic">{n.icon}</span>
            {"short" in n ? (
              <>
                <span className="nv-l">{n.name}</span>
                <span className="nv-s" aria-hidden="true">{n.short}</span>
              </>
            ) : (
              <span className="nv-l">{n.name}</span>
            )}
          </Link>
        ))}
        <div className="rail-f">
          <StorageChip />
          <button type="button" className="btn sec sm" onClick={toggleTheme}>Hell / dunkel</button>
        </div>
      </nav>
      <div className="main">
        <header className="bar">
          <h1>{current.title}</h1>
          <span className="mobile-only"><StorageChip /></span>
          <button type="button" className="btn sec sm mobile-only" onClick={toggleTheme} aria-label="Hell oder dunkel umschalten">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M9 2a7 7 0 0 1 0 14z" fill="currentColor" />
            </svg>
          </button>
        </header>
        <main className="page">{children}</main>
      </div>
    </div>
  );
}
