"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, Modal } from "@/components/ui";
import { Sortable } from "@/components/Sortable";
import { Locked, PlanBadge, PlanTag, useFeature } from "@/components/plan/Gate";
import { KPI_IDS, TILES, kpiLabel, moveTile, normalizeTiles, tilesFromTemplate, type KpiId, type TileId } from "@/lib/dashboard/tiles";
import { monthKey, parseDate, type DateStr } from "@/lib/domain/dates";
import { eur, num } from "@/lib/domain/format";
import { EMPTY_GOAL } from "@/lib/domain/quotas";
import { currentTaskList } from "@/lib/domain/tasks";
import { TEMPLATES, applyTemplateTasks, templateById, type TemplateId } from "@/lib/domain/templates";
import { useAccess } from "@/lib/plans/client";
import { getUpgradePlan, hasFeature } from "@/lib/plans/entitlements";
import { SHORTCUTS } from "@/lib/shortcuts";
import { useStore, useToday } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { requestDashboardEdit } from "@/lib/store/dashboard-edit";
import { prefs, usePrefs } from "@/lib/store/prefs";

/** Widgets als Liste anordnen, ein- und ausblenden; einzelne Kennzahlen ausblenden. Größe und Anordnung auch direkt auf dem Dashboard. */
export function DashboardCustomizer() {
  const p = usePrefs();
  const s = useStore();
  const access = useAccess();
  const can = useFeature("dashboard.customize");
  const setTiles = (fn: (t: typeof p.tiles) => typeof p.tiles) => prefs.set((cur) => ({ ...cur, tiles: fn(cur.tiles) }));
  const toggleKpi = (k: KpiId) =>
    prefs.set((cur) => ({ ...cur, hiddenKpis: cur.hiddenKpis.includes(k) ? cur.hiddenKpis.filter((x) => x !== k) : [...cur.hiddenKpis, k] }));
  return (
    <Locked feature="dashboard.customize" title="Dashboard anpassen">
      <div className="cust">
        <div>
          <h3 className="set-h">Widgets</h3>
          <p className="tiny muted" style={{ marginTop: 0 }}>
            Am Griff ziehen oder mit den Pfeilen verschieben. Der Haken blendet ein und aus. „Experte“: nur in der Expertenansicht.
            {" "}Größe ändern und hinzufügen geht direkt auf dem Dashboard: „Bearbeiten“ oben rechts oder ein Widget lange drücken.
          </p>
          <Link className="btn sec sm cust-go" href="/cockpit" onClick={() => requestDashboardEdit()}>Auf dem Dashboard bearbeiten</Link>
          <Sortable
            label="Reihenfolge der Widgets"
            items={p.tiles}
            keyOf={(t) => t.id}
            nameOf={(t) => TILES[t.id].name}
            disabled={!can}
            onMove={(from, to) => setTiles((t) => moveTile(t, from, to))}
            render={(t) => {
              const def = TILES[t.id];
              const ok = access ? hasFeature(access.ent, def.feature) : true;
              const need = ok ? null : getUpgradePlan(def.feature);
              return (
                <label className="tile-row">
                  <input
                    type="checkbox" checked={!t.hidden && ok} disabled={!ok}
                    onChange={() => setTiles((list) => list.map((x) => (x.id === t.id ? { ...x, hidden: !x.hidden } : x)))}
                  />
                  <span>
                    <b>{def.name}</b>
                    <small className="x-detail">{def.desc}</small>
                  </span>
                  {def.level === 3 && !need && !t.pinned && <span className="pill n" title="Erscheint nur in der Expertenansicht (Taste E)">Experte</span>}
                  {need && <PlanBadge plan={need} lock />}
                </label>
              );
            }}
          />
        </div>
        <div>
          <h3 className="set-h">Kennzahlen</h3>
          <div className="kpi-toggles">
            {KPI_IDS.map((k) => (
              <label key={k} className="ck">
                <input type="checkbox" checked={!p.hiddenKpis.includes(k)} onChange={() => toggleKpi(k)} />
                {kpiLabel(k, s?.state.data.closing)}
              </label>
            ))}
          </div>
          <button
            type="button" className="btn sec sm" style={{ marginTop: 12 }}
            onClick={() => prefs.set((cur) => ({ ...cur, tiles: cur.template ? tilesFromTemplate(templateById(cur.template).tiles) : normalizeTiles([]), hiddenKpis: [] }))}
          >
            Zurücksetzen
          </button>
        </div>
      </div>
    </Locked>
  );
}

export function DashboardSettings() {
  return (
    <Card title="Dashboard" sub="Welche Widgets du siehst und in welcher Reihenfolge." extra={<PlanTag feature="dashboard.customize" />}>
      <div className="cb"><DashboardCustomizer /></div>
    </Card>
  );
}

/** Vorlage wählen und mit Vorschau übernehmen. */
export function TemplatePicker({ onDone }: { onDone?: (id: TemplateId) => void }) {
  const s = useStore();
  const today = useToday();
  const access = useAccess();
  const p = usePrefs();
  const [pick, setPick] = useState<TemplateId | null>(null);
  const [withGoals, setWithGoals] = useState(true);
  const [withTiles, setWithTiles] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  const limit = access?.ent.limits.tasks ?? null;
  const tpl = pick ? templateById(pick) : null;
  const plan = useMemo(() => {
    if (!s || !today || !tpl) return null;
    return applyTemplateTasks(currentTaskList(s.state.data.versions, today), tpl, limit);
  }, [s, today, tpl, limit]);
  if (!s || !today) return null;
  const now = parseDate(today);
  const key = monthKey(now.getFullYear(), now.getMonth());
  const goal = s.state.data.goals[key] ?? EMPTY_GOAL;
  const hasGoal = goal.appointments + goal.clients + goal.partners + goal.revenue > 0;

  const apply = () => {
    if (!tpl || !plan) return;
    if (tpl.tasks.length) store.saveTasks(plan.tasks, today as DateStr);
    if (withGoals && !hasGoal && tpl.goal.appointments + tpl.goal.revenue + tpl.goal.clients + tpl.goal.partners > 0) {
      for (const f of ["appointments", "clients", "partners", "revenue"] as const) if (tpl.goal[f] > 0) store.setGoal(key, f, tpl.goal[f]);
    }
    prefs.set((cur) => ({ ...cur, template: tpl.id, tiles: withTiles && tpl.tiles.length ? tilesFromTemplate(tpl.tiles) : cur.tiles }));
    setDone(`Vorlage „${tpl.name}“ übernommen.${plan.skipped.length ? ` Wegen der Aufgaben-Grenze deines Tarifs archiviert: ${plan.skipped.join(", ")}.` : ""}`);
    setPick(null);
    onDone?.(tpl.id);
  };

  return (
    <div>
      <div className="tpl-grid" role="group" aria-label="Vorlagen">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" className="tpl" aria-pressed={(pick ?? p.template) === t.id} onClick={() => { setPick(t.id); setDone(null); }}>
            <b>{t.name}</b>
            <span>{t.desc}</span>
          </button>
        ))}
      </div>
      {done && <p className="msg-ok" role="status" style={{ marginTop: 12, borderRadius: 10 }}>{done}</p>}
      {tpl && plan && (
        <div className="tpl-pv" aria-label={`Vorschau: ${tpl.name}`} role="group">
          {tpl.tasks.length ? (
            <>
              <h3 className="set-h">Aufgaben ab heute</h3>
              <ul className="tpl-list">
                {plan.tasks.filter((t) => !t.archived).map((t) => (
                  <li key={t.id}>{t.name}{t.kind === "count" ? <small> · {num(t.target)} pro Tag</small> : null}</li>
                ))}
              </ul>
              {plan.skipped.length > 0 && (
                <p className="tiny" style={{ color: "var(--warn)" }}>
                  Dein Tarif erlaubt {num(limit ?? 0)} aktive Aufgaben. Archiviert, bis du mehr freischaltest: {plan.skipped.join(", ")}.
                </p>
              )}
              <p className="tiny muted">Aufgaben, die die Vorlage nicht kennt, werden archiviert, nicht gelöscht. Vergangene Tage behalten ihre Bewertung.</p>
            </>
          ) : (
            <p className="tiny muted">Deine Aufgaben bleiben, wie sie sind. Du stellst alles selbst zusammen.</p>
          )}
          {tpl.goal.appointments + tpl.goal.revenue > 0 && (
            <label className="ck">
              <input type="checkbox" checked={withGoals && !hasGoal} disabled={hasGoal} onChange={(e) => setWithGoals(e.target.checked)} />
              {hasGoal
                ? "Monatsziele: du hast schon eigene, die bleiben."
                : `Monatsziele vorschlagen: ${num(tpl.goal.appointments)} Termine, ${num(tpl.goal.clients)} Abschlüsse, ${eur(tpl.goal.revenue)}`}
            </label>
          )}
          {tpl.tiles.length > 0 && (
            <label className="ck">
              <input type="checkbox" checked={withTiles} onChange={(e) => setWithTiles(e.target.checked)} />
              Dashboard passend anordnen ({tpl.tiles.map((id: TileId) => TILES[id].name).slice(0, 4).join(", ")} …)
            </label>
          )}
          <div className="dlg-f" style={{ padding: "12px 0 0" }}>
            <button type="button" className="btn" onClick={apply}>Vorlage übernehmen</button>
            <button type="button" className="btn sec" onClick={() => setPick(null)}>Abbrechen</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProfileSettings() {
  const p = usePrefs();
  return (
    <Card title="Profil und Vorlage" sub={p.template ? `Aktuell: ${templateById(p.template).name}. Alles bleibt danach frei änderbar.` : "Vorschläge für Aufgaben, Ziele und Dashboard nach deiner Tätigkeit."}>
      <div className="cb"><TemplatePicker /></div>
    </Card>
  );
}

export function ShortcutList() {
  return (
    <dl className="keys">
      {SHORTCUTS.map((k) => (
        <div key={k.text}>
          <dt>{k.keys.map((x, i) => <kbd key={i}>{x}</kbd>)}</dt>
          <dd>{k.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Tastenkürzel" onClose={onClose} size="narrow">
      <div className="cb"><ShortcutList /></div>
    </Modal>
  );
}

export function ExtrasSettings() {
  const p = usePrefs();
  return (
    <Card title="Erfolge und Tastatur">
      <div className="cb">
        <label className="ck">
          <input type="checkbox" checked={p.achievements} onChange={(e) => prefs.set((c) => ({ ...c, achievements: e.target.checked }))} />
          Erfolge zeigen: Stufe, Wochen-Challenge, Meilensteine und Auszeichnungen
        </label>
        <p className="tiny muted" style={{ margin: "4px 0 14px" }}>Ruhig gestaltet und aus deinen echten Zahlen. Ausgeschaltet verschwindet die Kachel.</p>
        <label className="ck">
          <input type="checkbox" checked={p.shortcuts} onChange={(e) => prefs.set((c) => ({ ...c, shortcuts: e.target.checked }))} />
          Tastenkürzel verwenden
        </label>
        {p.shortcuts && <ShortcutList />}
      </div>
    </Card>
  );
}
