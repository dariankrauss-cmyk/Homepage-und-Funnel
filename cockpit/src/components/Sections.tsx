"use client";

/**
 * Bereiche einer Seite ein- und ausblenden (Analyse, Ziele). Jeder Bereich
 * trägt oben rechts ein Augen-Symbol. Ausgeblendet steht an seiner Stelle
 * kurz „Wieder einblenden“; danach holt ihn die Liste am Seitenende zurück.
 * Der Fokus landet jeweils auf dem passenden Knopf, nie am Seitenanfang.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { sectionDef, sectionsOf, type PageId, type SectionKey } from "@/lib/domain/sections";
import { setSectionHidden, showSections, useExpert, usePrefs } from "@/lib/store/prefs";

export const EYE_OFF = (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="8" cy="8" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
    <path d="M3 13 13 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

interface Ctx {
  hidden: ReadonlySet<SectionKey>;
  justHidden: SectionKey | null;
  /** Ausgeblendete Bereiche der Seite, die sich hier und jetzt zurückholen lassen */
  listed: (page: PageId) => SectionKey[];
  /** Steht der Bereich in dieser Ansicht und diesem Tarif auf der Seite? */
  offered: (key: SectionKey) => boolean;
  hide: (key: SectionKey) => void;
  show: (key: SectionKey) => void;
  showAll: (keys: readonly SectionKey[]) => void;
}

const SectionsContext = createContext<Ctx | null>(null);

function useSections(): Ctx {
  const c = useContext(SectionsContext);
  if (!c) throw new Error("Bereiche brauchen einen SectionsProvider");
  return c;
}

const buttonId = (key: SectionKey) => `bereich-${key.replace(".", "-")}`;
const UNDO_ID = "bereich-zurueck";

/**
 * Umschließt eine Seite. expertOnly: Bereiche, die auf dieser Seite gerade
 * nur in der Expertenansicht stehen, zusätzlich zu den fest so markierten.
 * locked: Bereiche in einer Gruppe, die der Tarif gerade nicht zeigt. Sie
 * bleiben ausgeblendet gespeichert, stehen aber nicht in der Liste: Einblenden
 * zeigte dort nichts.
 */
export function SectionsProvider(props: { children: ReactNode; expertOnly?: readonly SectionKey[]; locked?: readonly SectionKey[] }) {
  const { children, expertOnly = [], locked = [] } = props;
  const p = usePrefs();
  const expert = useExpert();
  const [justHidden, setJustHidden] = useState<SectionKey | null>(null);
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    document.getElementById(target)?.focus();
  });
  const hidden = new Set(p.hiddenSections);
  const offered = (key: SectionKey) =>
    !locked.includes(key) && (expert || !(sectionDef(key).expert || expertOnly.includes(key)));
  const value: Ctx = {
    hidden,
    justHidden,
    listed: (page) => sectionsOf(page).filter((k) => hidden.has(k) && offered(k)),
    offered,
    hide: (key) => {
      setSectionHidden(key, true);
      setJustHidden(key);
      focusNext.current = UNDO_ID;
    },
    show: (key) => {
      setSectionHidden(key, false);
      setJustHidden(null);
      focusNext.current = buttonId(key);
    },
    showAll: (keys) => {
      showSections(keys);
      setJustHidden(null);
      if (keys.length) focusNext.current = buttonId(keys[0]);
    },
  };
  return <SectionsContext.Provider value={value}>{children}</SectionsContext.Provider>;
}

/** Zeigt den Bereich, solange er nicht ausgeblendet ist. Gerade ausgeblendet: der Weg zurück an seiner Stelle. */
export function Section({ id, children }: { id: SectionKey; children: ReactNode }) {
  const c = useSections();
  if (!c.hidden.has(id)) return <>{children}</>;
  if (c.justHidden !== id || !c.offered(id)) return null;
  const name = sectionDef(id).name;
  return (
    <p className="sec-note" role="status">
      <span>„{name}“ ausgeblendet.</span>
      <button type="button" id={UNDO_ID} className="linkbtn" aria-label={`Wieder einblenden: ${name}`} onClick={() => c.show(id)}>
        Wieder einblenden
      </button>
    </p>
  );
}

/** Augen-Symbol für die Kopfzeile eines Bereichs. */
export function HideButton({ id }: { id: SectionKey }) {
  const c = useSections();
  return (
    <button type="button" id={buttonId(id)} className="icb sec-hide" title="Bereich ausblenden" aria-label={`${sectionDef(id).name} ausblenden`} onClick={() => c.hide(id)}>
      {EYE_OFF}
    </button>
  );
}

/**
 * Ausgeblendete Bereiche der Seite zum Zurückholen, soweit sie hier stehen
 * können: kompakt ohne die Expertenbereiche, ohne gesperrte Gruppen.
 */
export function HiddenSections({ page }: { page: PageId }) {
  const c = useSections();
  const list = c.listed(page);
  if (!list.length) return null;
  return (
    <div className="sec-add mt" role="group" aria-label="Ausgeblendete Bereiche">
      <span className="sec-add-l">Ausgeblendet</span>
      {list.map((k) => (
        <button key={k} type="button" className="chip" aria-label={`${sectionDef(k).name} einblenden`} onClick={() => c.show(k)}>
          <span aria-hidden="true">+</span> {sectionDef(k).name}
        </button>
      ))}
      {list.length > 1 && (
        <button type="button" className="linkbtn" onClick={() => c.showAll(list)}>Alle einblenden</button>
      )}
    </div>
  );
}
