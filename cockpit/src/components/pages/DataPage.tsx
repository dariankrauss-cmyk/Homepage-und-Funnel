"use client";

import { useRef, useState } from "react";
import { BackupError } from "@/lib/domain/backup";
import { todayStr } from "@/lib/domain/dates";
import { num } from "@/lib/domain/format";
import { useStore } from "@/lib/store/hooks";
import { exportBackup, importBackup, importSettings } from "@/lib/store/local";
import { reloadLook } from "@/lib/design/look";
import { brandSetting } from "@/lib/design/brand";
import { prefs } from "@/lib/store/prefs";
import { Card } from "../ui";
import { Skeleton } from "../Skeleton";

type Status = { kind: "ok" | "bad"; text: string } | null;

/** In der Vorschau auf claude.ai sind Downloads gesperrt; dort wird kopiert statt geladen. */
const PREVIEW = process.env.NEXT_PUBLIC_COCKPIT_PREVIEW === "1";

export default function DataPage() {
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>(null);
  const [copied, setCopied] = useState<Status>(null);
  if (!s) return <Skeleton />;
  const data = s.state.data;
  const dayCount = Object.values(data.days).filter((d) => Object.keys(d.counts).length || d.note || d.rest || d.appointments).length;
  const taskCount = new Set(data.versions.map((v) => v.id)).size;

  const download = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cockpit-sicherung-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const onFile = async (file: File) => {
    setStatus(null);
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      setStatus({ kind: "bad", text: "Die Datei ist keine gültige JSON-Sicherung." });
      return;
    }
    try {
      const r = importBackup(raw);
      const settings = importSettings(raw);
      if (settings) {
        prefs.reload();
        brandSetting.reload();
        reloadLook();
      }
      setStatus({
        kind: "ok",
        text: `Eingelesen: ${num(r.days)} Tage, ${num(r.newContacts)} neue Kontakte, ${num(r.tasks)} Aufgaben mit ihren Fassungen${r.profile ? `, ${num(r.profile)} ${r.profile === 1 ? "Profilangabe" : "Profilangaben"}` : ""}${r.misc ? `, ${num(r.misc)} ${r.misc === 1 ? "Angabe" : "Angaben"} aus „Sonstiges“` : ""}${settings ? " und deine Einstellungen" : ""}.`,
      });
    } catch (e) {
      setStatus({ kind: "bad", text: e instanceof BackupError ? e.message : "Die Sicherung konnte nicht gelesen werden." });
    }
  };

  return (
    <>
      <div className="notice" role="note">
        <span aria-hidden="true">!</span>
        <span>
          Noch gibt es keine Anmeldung. Deine Daten liegen nur im Speicher dieses Browsers und gehen verloren, wenn du ihn
          leerst oder das Gerät wechselst. Lade dir regelmäßig eine Sicherung herunter.
        </span>
      </div>

      <div className="kpis">
        <div className="kpi"><div className="lb">Tage mit Einträgen</div><div className="vl">{num(dayCount)}</div></div>
        <div className="kpi"><div className="lb">Aufgaben</div><div className="vl">{num(taskCount)}</div></div>
        <div className="kpi"><div className="lb">Kontakte in der NPL</div><div className="vl">{num(data.contacts.length)}</div></div>
        <div className="kpi"><div className="lb">Ziele und Reflexionen</div><div className="vl">{num(Object.keys(data.goals).length + Object.keys(data.reflections).length)}</div></div>
      </div>

      <div className="grid g2 mt">
        <Card title="Sicherung aus dem Prototyp übernehmen">
          <div className="cb">
            <p className="tiny muted" style={{ marginTop: 0 }}>
              Im bisherigen Cockpit unter „Daten &amp; Export“ auf „Sicherung (JSON)“ tippen und die Datei hier wählen.
              Sicherungen aus der alten Planungstabelle werden ebenfalls gelesen. Tage werden je Datum übernommen,
              Kontakte mit schon vorhandenem Namen übersprungen. Deine Aufgaben behalten ihre Fassungen, alte
              Auswertungen bleiben also korrekt.
            </p>
            <input
              ref={fileRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Sicherungsdatei wählen"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = "";
              }}
            />
            <button type="button" className="btn gold" onClick={() => fileRef.current?.click()}>Sicherung wählen</button>
            {status && (
              <p role="status" className="tiny" style={{ marginBottom: 0, color: status.kind === "ok" ? "var(--good)" : "var(--crit)", fontWeight: 600 }}>
                {status.text}
              </p>
            )}
          </div>
        </Card>
        <Card title="Sicherung herunterladen">
          <div className="cb">
            <p className="tiny muted" style={{ marginTop: 0 }}>
              Eine JSON-Datei mit allem: Aufgaben samt Fassungen, Tage, Kontakte, Ziele, Reflexionen und dein Profil. Du kannst sie
              jederzeit hier wieder einlesen.
            </p>
            {PREVIEW ? (
              <>
                <p className="tiny muted">In dieser Vorschau sind Downloads gesperrt. Kopiere die Sicherung und füge sie in eine Datei ein.</p>
                <button
                  type="button" className="btn sec"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(exportBackup());
                      setCopied({ kind: "ok", text: "Kopiert." });
                    } catch {
                      setCopied({ kind: "bad", text: "Der Browser hat das Kopieren verweigert." });
                    }
                  }}
                >
                  Sicherung kopieren
                </button>
                {copied && <p className="tiny" style={{ marginBottom: 0, fontWeight: 600, color: copied.kind === "ok" ? "var(--good)" : "var(--crit)" }}>{copied.text}</p>}
              </>
            ) : (
              <button type="button" className="btn sec" onClick={download}>Sicherung (JSON) herunterladen</button>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
