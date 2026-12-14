"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { saveLook, toggleMode } from "@/lib/design/look";
import { PALETTES, type PaletteId } from "@/lib/design/themes";
import { allowedPalettes } from "@/lib/design/access";
import { useAccess } from "@/lib/plans/client";
import { useStore } from "@/lib/store/hooks";
import { requestDashboardEdit } from "@/lib/store/dashboard-edit";
import { setSectionHidden, toggleView, useExpert } from "@/lib/store/prefs";
import type { SectionKey } from "@/lib/domain/sections";
import { visibleNav } from "./nav";
import { SHOW_DEMO_PAGES } from "./plan/TestTools";

type Action =
  /** reveal: ein Bereich, den das Ziel ausdrücklich zeigen soll, auch wenn er ausgeblendet ist */
  | { go: string; reveal?: SectionKey; edit?: boolean }
  | { do: "theme" | "help" | "view" }
  | { palette: PaletteId };

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  terms: string;
  action: Action;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");

/** Öffnet die Befehlspalette von überall (Kürzel, Schaltfläche). */
export function openPalette() {
  window.dispatchEvent(new CustomEvent("cockpit:palette"));
}

export function CommandPalette({ onClose, isAdmin, onHelp }: { onClose: () => void; isAdmin: boolean; onHelp: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const s = useStore();
  const expert = useExpert();
  const access = useAccess();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    input.current?.focus();
  }, []);

  const close = () => ref.current?.close();
  const go = (href: string, reveal?: SectionKey, edit?: boolean) => {
    close();
    // Vor dem Sprung einblenden: Auf derselben Seite fehlte sonst das Sprungziel.
    if (reveal) setSectionHidden(reveal, false);
    if (edit) requestDashboardEdit();
    router.push(href);
  };

  const run = (a: Action) => {
    if ("go" in a) return go(a.go, a.reveal, a.edit);
    close();
    if ("palette" in a) saveLook((c) => ({ ...c, palette: a.palette }));
    else if (a.do === "theme") toggleMode();
    else if (a.do === "view") toggleView();
    else onHelp();
  };

  const items = useMemo<Item[]>(() => {
    const out: Item[] = visibleNav(isAdmin, SHOW_DEMO_PAGES).map((n) => ({
      id: `nav-${n.href}`, group: "Seiten", label: n.title, terms: `${n.name} ${n.terms ?? ""}`, action: { go: n.href },
    }));
    out.push(
      { id: "new-contact", group: "Aktionen", label: "Neuen Kontakt anlegen", hint: "N", terms: "kontakt hinzufügen neu npl name", action: { go: "/cockpit/npl?neu=1" } },
      { id: "theme", group: "Aktionen", label: "Hell und dunkel wechseln", hint: "⇧ D", terms: "modus dunkel hell theme nacht", action: { do: "theme" } },
      { id: "view", group: "Aktionen", label: expert ? "Kompaktansicht" : "Expertenansicht", hint: "E", terms: "ansicht experte kompakt details rechenwege tabellen", action: { do: "view" } },
      { id: "dash", group: "Aktionen", label: "Dashboard bearbeiten", terms: "anpassen widgets kacheln anordnen ausblenden hinzufügen größe sonstiges", action: { go: "/cockpit", edit: true } },
      { id: "week", group: "Aktionen", label: "Wochenbericht öffnen", terms: "bericht woche pdf", action: { go: "/cockpit/berichte?r=week" } },
      { id: "month", group: "Aktionen", label: "Monatsbericht öffnen", terms: "bericht monat pdf", action: { go: "/cockpit/berichte?r=month" } },
      { id: "sim", group: "Aktionen", label: "Zielrechner öffnen", terms: "simulator umsatzziel rechnen", action: { go: "/cockpit/ziele#zielrechner", reveal: "ziele.zielrechner" } },
      { id: "backup", group: "Aktionen", label: "Daten sichern", terms: "backup export sicherung datei", action: { go: "/cockpit/daten" } },
      { id: "help", group: "Aktionen", label: "Tastenkürzel anzeigen", hint: "?", terms: "hilfe tastatur shortcuts", action: { do: "help" } },
    );
    const allowed = access ? allowedPalettes(access.ent) : null;
    for (const p of PALETTES) {
      if (allowed && !allowed.has(p.id)) continue;
      out.push({ id: `pal-${p.id}`, group: "Farbwelten", label: `Farbwelt ${p.name}`, hint: p.colors, terms: `theme farbe ${p.colors}`, action: { palette: p.id } });
    }
    for (const c of s?.state.data.contacts ?? []) {
      out.push({ id: `c-${c.id}`, group: "Kontakte", label: c.name, hint: c.reach || undefined, terms: `${c.reach} ${c.job}`, action: { go: `/cockpit/npl?c=${encodeURIComponent(c.id)}` } });
    }
    return out;
  }, [s, access, isAdmin, expert]);

  const shown = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    const hits = items.filter((it) => {
      if (!tokens.length) return it.group !== "Kontakte";
      const hay = norm(`${it.label} ${it.terms} ${it.group}`);
      return tokens.every((t) => hay.includes(t));
    });
    // Kontakte höchstens acht, damit Seiten und Aktionen sichtbar bleiben.
    let contacts = 0;
    return hits.filter((h) => h.group !== "Kontakte" || ++contacts <= 8);
  }, [items, q]);

  const cur = Math.min(active, Math.max(0, shown.length - 1));
  const groups = [...new Set(shown.map((x) => x.group))];

  return (
    <dialog ref={ref} className="dlg palette" aria-label="Befehlspalette" onClose={onClose}>
      <div className="pal-in">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M12 12l3.6 3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        <input
          ref={input} type="text" role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={shown[cur] ? `${listId}-${shown[cur].id}` : undefined}
          aria-label="Suchen oder Befehl eingeben" placeholder="Seite, Aktion, Kontakt oder Farbwelt…" value={q}
          onChange={(e) => { setQ(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); if (shown[cur]) run(shown[cur].action); }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div id={listId} role="listbox" aria-label="Treffer" className="pal-list">
        {!shown.length && <p className="pal-empty">Nichts gefunden für „{q}“.</p>}
        {groups.map((g) => (
          <div key={g} role="group" aria-label={g}>
            <div className="pal-g" aria-hidden="true">{g}</div>
            {shown.filter((x) => x.group === g).map((it) => {
              const i = shown.indexOf(it);
              return (
                <div
                  key={it.id} id={`${listId}-${it.id}`} role="option" aria-selected={i === cur} className="pal-o"
                  onMouseMove={() => setActive(i)} onClick={() => run(it.action)}
                >
                  <span>{it.label}</span>
                  {it.hint && <small>{it.hint}</small>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </dialog>
  );
}
