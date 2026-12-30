"use client";

import Link from "next/link";
import { useState } from "react";
import { TemplatePicker } from "./settings/sections";
import { saveLook, useLook } from "@/lib/design/look";
import { PALETTES, type PaletteId } from "@/lib/design/themes";
import { useStore } from "@/lib/store/hooks";
import { prefs, usePrefs } from "@/lib/store/prefs";
import { useAccess } from "@/lib/plans/client";
import { allowedPalettes, paletteUpgrade } from "@/lib/design/access";
import { PLANS } from "@/lib/plans/config";

const STEPS = ["Tätigkeit", "Aussehen", "Los geht’s"] as const;

/**
 * Geführte Einrichtung als ruhige Karte oben im Dashboard, kein Pop-up.
 * Lässt sich jederzeit überspringen; alles bleibt unter Einstellungen änderbar.
 */
export function Onboarding() {
  const p = usePrefs();
  const s = useStore();
  const look = useLook();
  const access = useAccess();
  const [step, setStep] = useState(0);
  if (p.onboarded || !s) return null;
  const data = s.state.data;
  const returning = Object.keys(data.days).length > 0 || data.contacts.length > 0;
  const finish = () => prefs.set((c) => ({ ...c, onboarded: true }));
  const allowed = access ? allowedPalettes(access.ent) : null;
  const quick: PaletteId[] = ["signature", "obsidian", "executive", "emerald", "arctic", "minimal"];

  return (
    <section className="card onb tile" aria-labelledby="onb-t">
      <div className="onb-h">
        <div>
          <span className="onb-k">{returning ? "Neu im Cockpit" : "Willkommen"}</span>
          <h2 id="onb-t">{returning ? "Richte dein Cockpit in drei kurzen Schritten neu ein" : "Richte dein Cockpit in drei kurzen Schritten ein"}</h2>
        </div>
        <button type="button" className="btn sec sm" onClick={finish}>Überspringen</button>
      </div>
      <ol className="onb-steps" aria-label="Schritte">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : undefined}>
            <span>{i + 1}</span>{name}
          </li>
        ))}
      </ol>
      <div className="cb">
        {step === 0 && (
          <>
            <p className="onb-p">
              Wähle, womit du arbeitest. Die Vorlage schlägt Aufgaben, Monatsziele und Dashboard vor; du siehst vorher alles und kannst es danach jederzeit ändern.
              {returning && " Deine Einträge bleiben unverändert."}
            </p>
            <TemplatePicker onDone={() => setStep(1)} />
            <div className="dlg-f" style={{ padding: "14px 0 0" }}>
              <button type="button" className="btn sec" onClick={() => setStep(1)}>Ohne Vorlage weiter</button>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <p className="onb-p">Wähle eine Farbwelt. Alle weiteren, Akzentfarbe, Schriftgröße und Dichte findest du unter Einstellungen.</p>
            <div className="pal-quick" role="group" aria-label="Farbwelt">
              {quick.map((id) => {
                const def = PALETTES.find((x) => x.id === id)!;
                const ok = !allowed || allowed.has(id);
                const need = ok ? null : paletteUpgrade(id);
                return (
                  <button key={id} type="button" className="pq" aria-pressed={look.palette === id} disabled={!ok} onClick={() => saveLook((c) => ({ ...c, palette: id }))}>
                    <i style={{ background: def.dark.bg }} /><i style={{ background: def.light.accent }} /><i style={{ background: def.light.accent2 }} />
                    <span>{def.name}{need && ` · ${PLANS[need].name}`}</span>
                  </button>
                );
              })}
            </div>
            <div className="seg" role="group" aria-label="Modus" style={{ marginTop: 12 }}>
              {([["light", "Hell"], ["dark", "Dunkel"], ["system", "Wie Gerät"]] as const).map(([m, name]) => (
                <button key={m} type="button" aria-pressed={look.mode === m} onClick={() => saveLook((c) => ({ ...c, mode: m }))}>{name}</button>
              ))}
            </div>
            <div className="dlg-f" style={{ padding: "14px 0 0" }}>
              <button type="button" className="btn" onClick={() => setStep(2)}>Weiter</button>
              <button type="button" className="btn sec" onClick={() => setStep(0)}>Zurück</button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <ul className="onb-tips">
              <li><b>Tagesplanung:</b> Zähle jede Aktivität mit Plus. Der Tag bewertet sich selbst.</li>
              <li><b>Abschluss:</b> Unter „Ergebnisse des Tages“ zählst du Termine und Abschlüsse, mit deinen eigenen Begriffen.</li>
              <li><b>Schnellzugriff:</b> <kbd>Strg</kbd> <kbd>K</kbd> öffnet die Befehlspalette, <kbd>?</kbd> zeigt alle Kürzel.</li>
              <li><b>Deine Daten:</b> Liegen auf diesem Gerät. Unter <Link href="/cockpit/daten">Daten</Link> sicherst du sie als Datei.</li>
            </ul>
            <div className="dlg-f" style={{ padding: "14px 0 0" }}>
              <button type="button" className="btn" onClick={finish}>Fertig</button>
              <Link className="btn sec" href="/cockpit/tag" onClick={finish}>Zur Tagesplanung</Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
