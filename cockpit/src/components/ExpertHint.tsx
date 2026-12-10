"use client";

/** Eine ruhige Zeile in der Kompaktansicht: was die Expertenansicht hier zusätzlich zeigt. */
import { setView } from "@/lib/store/prefs";

export function ExpertHint({ what }: { what: string }) {
  return (
    <p className="x-compact expert-hint">
      <span>Mehr in der Expertenansicht: {what}.</span>
      <button type="button" className="linkbtn" onClick={() => setView("expert")}>Expertenansicht einschalten</button>
    </p>
  );
}
