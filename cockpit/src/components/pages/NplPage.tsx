"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import {
  POTENTIALS, PRIORITIES, PROXIMITY, STATUSES, stageOf, statusName,
  type PotentialId, type PriorityId, type StatusId,
} from "@/lib/domain/catalog";
import { toCsv } from "@/lib/domain/briefing";
import {
  autoPriority, autoPriorityWhy, contactsCsvRows, dueFollowUps, duplicateIds, duplicatesOf, filterContacts, followAutoPriority,
  isFiltered, KANBAN, liveContacts, markContacted, nameKey, overdueFollowUps, QUICK_FILTERS, scheduleFollowUp, setStatus, setStop,
  suggestFollowUp, todayList, todayReason, type Contact, type QuickFilter,
} from "@/lib/domain/contacts";
import { addDays, fmtShort, type DateStr } from "@/lib/domain/dates";
import { num } from "@/lib/domain/format";
import { NPL_GOAL } from "@/lib/domain/insights";
import { parseContacts, type ParsedContact } from "@/lib/domain/phonebook";
import { saveText } from "@/lib/download";
import type { PlanId } from "@/lib/plans/config";
import { getUpgradePlan, type LimitState } from "@/lib/plans/entitlements";
import { useStore, useToday } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { resetNplFilter, setNplUi, useNplUi, type NplUi } from "@/lib/store/npl-ui";
import { dropQueryParams, useQueryParam } from "@/lib/url";
import { LimitMeter, Locked, LOCK_ICON, upgradeHref, useFeature, useLimit } from "../plan/Gate";
import { DateField, Empty, Kpi, NoteField, TextField } from "../ui";
import { Skeleton } from "../Skeleton";

/** So viele Zeilen zeigt die Tabelle auf einmal. Telefonbücher haben schnell 1.000 Namen. */
const PAGE = 100;
/** So viele Karten je Kanban-Spalte. */
const KANBAN_LIMIT = 40;
const TOP_PARTNERS = 25;
const TOP_CLIENTS = 50;

const potentialName = (id: string) => POTENTIALS.find((p) => p.id === id)?.name ?? "–";
const priorityName = (id: string) => PRIORITIES.find((p) => p.id === id)?.name ?? "–";
const shownName = (c: Contact) => c.name || "(ohne Namen)";
const contacts1 = (n: number) => `${num(n)} ${n === 1 ? "Kontakt" : "Kontakte"}`;

function statusPill(id: StatusId): string {
  if (id === "gewonnen") return "pill g";
  if (id === "nein") return "pill c";
  return stageOf(id) >= 3 ? "pill t" : "pill n";
}

export default function NplPage() {
  const s = useStore();
  const today = useToday();
  const ui = useNplUi();
  const count = s ? s.state.data.contacts.length : 0;
  const limit = useLimit("contacts", count);
  const kanbanOk = useFeature("crm.kanban");
  const importOk = useFeature("crm.import");
  const askedId = useQueryParam("c");
  const askedNew = useQueryParam("neu");
  const [openId, setOpenId] = useState<string | null>(null);
  const [handled, setHandled] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [paging, setPaging] = useState({ sig: "", n: PAGE });
  const nameRef = useRef<HTMLInputElement>(null);
  const ready = Boolean(s && today);

  // Kontakt aus der Adresse öffnen (Befehlspalette, Dashboard, Briefing): /cockpit/npl?c=…
  if (askedId !== handled) {
    setHandled(askedId);
    if (askedId) setOpenId(askedId);
  }
  useEffect(() => {
    if (askedId) dropQueryParams("c");
  }, [askedId]);
  // Neuer Kontakt per Taste N oder Befehlspalette: /cockpit/npl?neu=1
  useEffect(() => {
    if (!askedNew || !ready) return;
    nameRef.current?.focus();
    nameRef.current?.scrollIntoView({ block: "center" });
    dropQueryParams("neu");
  }, [askedNew, ready]);

  if (!s || !today) return <Skeleton />;

  const all = s.state.data.contacts;
  const live = liveContacts(all);
  const due = dueFollowUps(all, today).length;
  const overdue = overdueFollowUps(all, today).length;
  const partners = all.filter((c) => c.topPartner).length;
  const clients = all.filter((c) => c.topClient).length;
  const won = all.filter((c) => c.status === "gewonnen").length;
  const suggestions = todayList(all, today);
  const rows = filterContacts(all, ui, today);
  // Neue Filter zeigen wieder die erste Seite.
  const sig = JSON.stringify([ui.q, ui.potential, ui.priority, ui.status, ui.only]);
  if (paging.sig !== sig) setPaging({ sig, n: PAGE });
  const shown = paging.sig === sig ? paging.n : PAGE;
  const open = openId ? all.find((c) => c.id === openId) : undefined;
  const dups = duplicateIds(all);

  return (
    <>
      <div className="kpis">
        <Kpi
          label="Kontakte" value={num(all.length)}
          sub={all.length < NPL_GOAL ? `noch ${num(NPL_GOAL - all.length)} bis ${NPL_GOAL}` : `Ziel von ${NPL_GOAL} erreicht`}
          progress={Math.min(all.length / NPL_GOAL, 1)}
        />
        <Kpi label="Follow-ups fällig" value={num(due)} sub={overdue ? `${num(overdue)} davon überfällig` : "nichts überfällig"} />
        <Kpi label="Top 25 Vertriebspartner" value={`${num(partners)} / ${TOP_PARTNERS}`} progress={Math.min(partners / TOP_PARTNERS, 1)} />
        <Kpi label="Top 50 Mandanten" value={`${num(clients)} / ${TOP_CLIENTS}`} progress={Math.min(clients / TOP_CLIENTS, 1)} />
        <Kpi label="Gewonnen" value={num(won)} sub={`aus ${contacts1(live.length)} ohne „Kein Interesse“ und Kontaktstopp`} />
      </div>

      <section className="card" style={{ marginTop: 14 }}>
        <div className="ch">
          <h2>Wen sollte ich heute kontaktieren?</h2>
          <div className="sub">Nach Priorität, fälliger Wiedervorlage und Stillstand. Ohne „Kein Interesse“, Kontaktstopp und Gewonnene.</div>
        </div>
        {suggestions.length ? (
          <div className="chips">
            {suggestions.map((c) => {
              const why = todayReason(c, today);
              const color = why === "überfällig" ? "var(--crit)" : c.priority === "hoch" ? "var(--gold)" : "var(--teal)";
              return (
                <button key={c.id} type="button" className="chip" onClick={() => setOpenId(c.id)}>
                  <span className="dot" style={{ background: color }} />
                  {shownName(c)}
                  {why && <span className="mini muted">· {why}</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <Empty title="Keine Vorschläge">Trag Kontakte ein und setz Prioritäten. Dann steht hier, mit wem du heute anfängst.</Empty>
        )}
      </section>

      <section className="card" style={{ marginTop: 14 }}>
        <div className="ch">
          <h2>Namensliste</h2>
          <div className="sub">
            {rows.length === all.length ? contacts1(all.length) : `${num(rows.length)} von ${num(all.length)} sichtbar`}
          </div>
          <div className="seg" role="group" aria-label="Ansicht">
            {(["table", "kanban"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={ui.view === v} onClick={() => setNplUi({ view: v })}>
                {v === "kanban" && kanbanOk === false && LOCK_ICON}
                {v === "table" ? "Tabelle" : "Kanban"}
              </button>
            ))}
          </div>
          {importOk === false ? (
            <Link className="btn sec sm" href={upgradeHref("crm.import", getUpgradePlan("crm.import"))}>{LOCK_ICON} Importieren</Link>
          ) : (
            <button type="button" className="btn sec sm" onClick={() => setImporting(true)}>Importieren</button>
          )}
          <button
            type="button" className="btn sec sm" disabled={!rows.length}
            onClick={async () => {
              const r = await saveText(`namensliste-${today}.csv`, toCsv(contactsCsvRows(rows)), "text/csv;charset=utf-8");
              const what = rows.length === all.length ? contacts1(rows.length) : `${contacts1(rows.length)} (aktuelle Filter)`;
              setNotice(r === "saved" ? `${what} als CSV gespeichert.` : r === "copied" ? `${what} als CSV in die Zwischenablage kopiert.` : "Export nicht möglich.");
            }}
          >
            CSV-Export
          </button>
        </div>

        <QuickAdd
          inputRef={nameRef} limit={limit}
          onAdded={(name, duplicate) =>
            setNotice(duplicate ? `„${name}“ steht jetzt in der Liste. Den Namen gab es schon einmal.` : `„${name}“ steht jetzt in der Liste.`)}
          names={all}
        />
        <LimitMeter resource="contacts" usage={all.length} className="npl-limit" />
        {notice && <p role="status" className="tiny npl-msg">{notice}</p>}

        <Filters ui={ui} />

        {!rows.length ? (
          all.length ? (
            <Empty title="Kein Treffer">Kein Kontakt passt zu diesen Filtern.</Empty>
          ) : (
            <Empty title="Noch keine Kontakte">Trag Namen oben ein oder importier dein Telefonbuch. Ziel sind mindestens {NPL_GOAL}.</Empty>
          )
        ) : ui.view === "kanban" ? (
          <Locked feature="crm.kanban" title="Kanban-Ansicht" preview={<KanbanDemo />}>
            <Kanban rows={rows} today={today} onOpen={setOpenId} />
          </Locked>
        ) : (
          <>
            <ContactTable rows={rows.slice(0, shown)} dups={dups} today={today} onOpen={setOpenId} />
            {rows.length > shown && (
              <div style={{ padding: "12px 14px" }}>
                <button type="button" className="btn sec sm" onClick={() => setPaging({ sig, n: shown + PAGE })}>
                  Weitere {num(Math.min(PAGE, rows.length - shown))} anzeigen
                </button>
                <span className="tiny muted" style={{ marginLeft: 10 }}>{num(rows.length - shown)} noch nicht angezeigt</span>
              </div>
            )}
          </>
        )}
      </section>

      {open && (
        <ContactDialog
          key={open.id} contact={open} today={today} all={all}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
          onDeleted={(name) => {
            setOpenId(null);
            setNotice(`„${name}“ wurde gelöscht.`);
          }}
        />
      )}
      {importing && (
        <ImportDialog
          contacts={all} left={limit?.limit === null || !limit ? null : Math.max(0, limit.limit - all.length)}
          upgrade={limit?.upgrade ?? null}
          onClose={() => setImporting(false)}
          onDone={(n) => {
            setImporting(false);
            setNotice(n ? `${contacts1(n)} übernommen. Nächster Schritt: Potenzial zuordnen.` : "Keine neuen Kontakte übernommen.");
          }}
        />
      )}
    </>
  );
}

/** Schnellerfassung: Enter speichert und springt zurück ins Namensfeld. */
function QuickAdd(props: {
  names: readonly Contact[];
  inputRef: RefObject<HTMLInputElement | null>;
  limit: LimitState | null;
  onAdded: (name: string, duplicate: boolean) => void;
}) {
  const { names, onAdded, inputRef: nameRef } = props;
  const [name, setName] = useState("");
  const [reach, setReach] = useState("");
  // Grenze des Tarifs: Bestehende Kontakte bleiben, nur Neuanlagen ruhen.
  const blocked = props.limit !== null && !props.limit.canCreate;
  const commit = () => {
    const n = name.trim();
    if (blocked) return;
    if (!n) {
      nameRef.current?.focus();
      return;
    }
    const duplicate = names.some((c) => nameKey(c.name) === nameKey(n));
    store.addContact(n, reach);
    setName("");
    setReach("");
    nameRef.current?.focus();
    onAdded(n, duplicate);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
  };
  return (
    <div className="qadd">
      <input
        ref={nameRef} type="text" placeholder="Name" aria-label="Name" maxLength={120} disabled={blocked}
        value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onKey}
      />
      <input
        type="text" placeholder="Telefon oder @profil" aria-label="Kontaktmöglichkeit" maxLength={200} disabled={blocked}
        value={reach} onChange={(e) => setReach(e.target.value)} onKeyDown={onKey}
      />
      <button type="button" className="btn" onClick={commit} disabled={blocked}>Hinzufügen</button>
      <span className="tiny muted">{blocked ? "Neue Kontakte ruhen, bis du unter der Grenze bist oder deinen Tarif erweiterst." : "Enter speichert und springt zurück zum Namen."}</span>
    </div>
  );
}

function Filters({ ui }: { ui: NplUi }) {
  return (
    <div className="tb">
      <input
        type="text" placeholder="Suchen" aria-label="Kontakte durchsuchen" value={ui.q}
        onChange={(e) => setNplUi({ q: e.target.value })}
      />
      <select aria-label="Potenzial" value={ui.potential} onChange={(e) => setNplUi({ potential: e.target.value as PotentialId | "" })}>
        <option value="">Alle Potenziale</option>
        {POTENTIALS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select aria-label="Priorität" value={ui.priority} onChange={(e) => setNplUi({ priority: e.target.value as PriorityId | "" })}>
        <option value="">Alle Prioritäten</option>
        {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select aria-label="Status" value={ui.status} onChange={(e) => setNplUi({ status: e.target.value as StatusId | "" })}>
        <option value="">Alle Status</option>
        {STATUSES.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
      </select>
      <select aria-label="Schnellfilter" value={ui.only} onChange={(e) => setNplUi({ only: e.target.value as QuickFilter })}>
        {QUICK_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <button type="button" className="btn sec sm" onClick={resetNplFilter} disabled={!isFiltered(ui)}>Zurücksetzen</button>
    </div>
  );
}

/** Die Liste zeigt sieben Spalten; alles Weitere steht im Kontakt. */
function ContactTable({ rows, dups, today, onOpen }: { rows: readonly Contact[]; dups: Set<string>; today: DateStr; onOpen: (id: string) => void }) {
  return (
    <div className="scroll">
      <table className="npl">
        <thead>
          <tr>
            <th>Name</th>
            <th>Kontaktmöglichkeit</th>
            <th>Potenzial</th>
            <th>Priorität</th>
            <th>Status</th>
            <th>Nächste Aktion</th>
            <th>Follow-up</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const late = Boolean(c.followUp) && c.followUp < today && c.status !== "nein" && !c.stop;
            return (
              <tr key={c.id} className={c.stop ? "stopped" : undefined}>
                <td>
                  <button type="button" className="nmbtn" onClick={() => onOpen(c.id)}>{shownName(c)}</button>
                  {c.topPartner && <span className="pill au" title="Top 25 Vertriebspartner">VP25</span>}
                  {c.topClient && <span className="pill t" title="Top 50 Mandanten">M50</span>}
                  {dups.has(c.id) && <span className="pill w" title="Gleicher Name oder gleiche Kontaktmöglichkeit wie ein anderer Eintrag">doppelt?</span>}
                </td>
                <td className="tiny">{c.reach || "–"}</td>
                <td className="tiny">{potentialName(c.potential)}</td>
                <td><span className={c.priority === "hoch" ? "pill au" : "pill n"}>{priorityName(c.priority)}</span></td>
                <td>
                  {c.stop
                    ? <span className="pill c" title={c.stopSince ? `seit ${fmtShort(c.stopSince)}` : undefined}>Kontaktstopp</span>
                    : <span className={statusPill(c.status)}>{statusName(c.status)}</span>}
                </td>
                <td className="tiny clip">{c.nextStep || "–"}</td>
                <td className={`tiny${late ? " late" : ""}`}>
                  {c.followUp ? fmtShort(c.followUp) : "–"}
                  {late && <span className="sr-only"> (überfällig)</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function kanbanSub(c: Contact, today: DateStr): string {
  const parts: string[] = [];
  if (c.priority === "hoch") parts.push("Hoch");
  if (c.followUp) parts.push(c.followUp < today ? "überfällig" : `Follow-up ${fmtShort(c.followUp)}`);
  if (c.nextStep) parts.push(c.nextStep);
  return parts.join(" · ") || "–";
}

function Kanban({ rows, today, onOpen }: { rows: readonly Contact[]; today: DateStr; onOpen: (id: string) => void }) {
  return (
    <div className="kan">
      {KANBAN.map((col) => {
        const list = rows.filter((c) => col.statuses.includes(c.status));
        return (
          <div key={col.name} className="kcol" role="group" aria-label={`${col.name}: ${contacts1(list.length)}`}>
            <h3>
              {col.name}
              <em>{num(list.length)}</em>
            </h3>
            {list.slice(0, KANBAN_LIMIT).map((c) => (
              <button key={c.id} type="button" className="kc" onClick={() => onOpen(c.id)}>
                <b>{shownName(c)}</b>
                <span>{kanbanSub(c, today)}</span>
              </button>
            ))}
            {list.length > KANBAN_LIMIT && (
              <p className="mini muted" style={{ margin: 0, padding: "2px 10px 10px" }}>
                … und {num(list.length - KANBAN_LIMIT)} weitere. Die Tabelle zeigt alle.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Beispielansicht für gesperrtes Kanban, ohne echte Namen. */
function KanbanDemo() {
  return (
    <div className="kan demo" aria-hidden="true">
      {["Neu", "Im Gespräch", "Termin"].map((t, i) => (
        <div key={t} className="kcol">
          <h3>{t}<em>{3 - i}</em></h3>
          {Array.from({ length: 3 - i }, (_, k) => <div key={k} className="kc"><b>Beispiel {k + 1}</b><span>Nächster Schritt</span></div>)}
        </div>
      ))}
    </div>
  );
}

function Select(props: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void }) {
  return (
    <label className="fl">
      {props.label}
      <select value={props.value} aria-label={props.label} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  );
}

/** Kontakt bearbeiten. Jede Änderung wird sofort gespeichert, Texte beim Verlassen des Felds. */
function ContactDialog(props: {
  contact: Contact; today: DateStr; all: readonly Contact[];
  onOpen: (id: string) => void; onClose: () => void; onDeleted: (name: string) => void;
}) {
  const { contact: c, today } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const smart = useFeature("followups.advanced");
  const suggestion = suggestFollowUp(c, today);
  const auto = autoPriority(c);
  const twins = duplicatesOf(c, props.all);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const up = (fn: (x: Contact) => Contact) => store.updateContact(c.id, fn);
  function field<K extends keyof Contact>(key: K) {
    return (v: Contact[K]) => up((x) => (x[key] === v ? x : { ...x, [key]: v }));
  }

  return (
    <dialog ref={ref} className="dlg narrow" aria-labelledby="cd-title" onClose={props.onClose}>
      <div className="ch">
        <h2 id="cd-title">{shownName(c)}</h2>
        <button type="button" className="icb" style={{ marginLeft: "auto" }} aria-label="Schließen" onClick={() => ref.current?.close()}>✕</button>
      </div>
      <div className="fgrid">
        <div className="wide">
          <TextField label="Name" value={c.name} required maxLength={120} onCommit={field("name")} />
        </div>
        <div className="wide">
          <TextField label="Kontaktmöglichkeit" value={c.reach} placeholder="Telefon oder @profil" onCommit={field("reach")} />
        </div>
        {twins.length > 0 && (
          <div className="wide notice dup-note" role="status">
            <span>Möglicherweise doppelt:</span>
            {twins.slice(0, 3).map((t) => (
              <button key={t.id} type="button" className="btn sec sm" onClick={() => props.onOpen(t.id)}>{shownName(t)} öffnen</button>
            ))}
          </div>
        )}
        <Select
          label="Potenzial" value={c.potential} options={POTENTIALS.map((p) => [p.id, p.name] as const)}
          onChange={(v) => up((x) => followAutoPriority(x, { ...x, potential: v as PotentialId }))}
        />
        <Select
          label="Kontaktnähe" value={c.proximity} options={[["", "–"], ...PROXIMITY.map((n) => [n, n] as const)]}
          onChange={(v) => up((x) => followAutoPriority(x, { ...x, proximity: v as Contact["proximity"] }))}
        />
        <div>
          <Select
            label="Priorität" value={c.priority} options={PRIORITIES.map((p) => [p.id, p.name] as const)}
            onChange={(v) => field("priority")(v as PriorityId)}
          />
          <p className="mini muted auto-prio">
            {auto === c.priority
              ? `Passt zum Vorschlag (${autoPriorityWhy(c)}).`
              : <>Vorschlag: {priorityName(auto)} ({autoPriorityWhy(c)}). <button type="button" className="linkbtn" onClick={() => field("priority")(auto)}>Übernehmen</button></>}
          </p>
        </div>
        <Select
          label="Status" value={c.status} options={STATUSES.map((st) => [st.id, st.name] as const)}
          onChange={(v) => up((x) => setStatus(x, v as StatusId, today))}
        />
        <DateField label="Letzter Kontakt" value={c.lastContact} onCommit={field("lastContact")} />
        <DateField label="Follow-up" value={c.followUp} onCommit={field("followUp")} />
        <div className="wide">
          <TextField label="Nächster Schritt" value={c.nextStep} placeholder="Konkrete nächste Aktion" onCommit={field("nextStep")} />
        </div>
        <div className="wide">
          <label className="fl" htmlFor="cd-note">Notizen</label>
          <NoteField id="cd-note" label="Notizen" initial={c.note} onSave={(v) => up((x) => (x.note === v ? x : { ...x, note: v }))} />
        </div>

        {!c.stop && (
          <div className="wide">
            {smart === false ? (
              <Locked feature="followups.advanced" compact title="Wiedervorlage-Vorschlag"><span /></Locked>
            ) : suggestion && smart ? (
              <div className="fu-suggest">
                <span>
                  <b>Vorschlag: {fmtShort(suggestion.date)}</b> (in {suggestion.days} {suggestion.days === 1 ? "Tag" : "Tagen"}). {suggestion.why}
                </span>
                <button
                  type="button" className="btn sec sm" disabled={c.followUp === suggestion.date}
                  onClick={() => up((x) => scheduleFollowUp(x, suggestion.date, today))}
                >
                  {c.followUp === suggestion.date ? "Übernommen" : "Übernehmen"}
                </button>
              </div>
            ) : null}
          </div>
        )}

        <div className="wide qact" role="group" aria-label="Schnellaktionen">
          <button type="button" className="btn sec sm" disabled={c.stop} onClick={() => up((x) => markContacted(x, today))}>Heute kontaktiert</button>
          <button type="button" className="btn sec sm" disabled={c.stop} onClick={() => up((x) => scheduleFollowUp(x, addDays(today, 7), today))}>In 7 Tagen wieder</button>
          <button type="button" className="btn sec sm" disabled={c.stop} onClick={() => up((x) => scheduleFollowUp(x, addDays(today, 30), today))}>In 30 Tagen wieder</button>
          <button type="button" className="btn gold sm" disabled={c.stop || c.status === "termin"} onClick={() => up((x) => setStatus(x, "termin", today))}>
            Termin vereinbart
          </button>
          <button type="button" className="btn gold sm" disabled={c.stop || c.status === "gewonnen"} onClick={() => up((x) => setStatus(x, "gewonnen", today))}>
            Gewonnen
          </button>
        </div>

        <div className={`wide stopbox${c.stop ? " on" : ""}`}>
          <label className="ck">
            <input type="checkbox" checked={c.stop} onChange={(e) => up((x) => setStop(x, e.target.checked, today))} />
            Kontaktstopp
          </label>
          <span className="mini muted">
            {c.stop
              ? `Seit ${c.stopSince ? fmtShort(c.stopSince) : "unbekannt"}: nicht mehr ansprechen. Erscheint in keinem Vorschlag und keiner Wiedervorlage; die Daten bleiben, bis du den Kontakt löschst.`
              : "Für Menschen, die nicht mehr angesprochen werden möchten. Respektiere das, auch wenn das Potenzial hoch ist."}
          </span>
        </div>

        <div className="wide qact">
          <label className="ck">
            <input type="checkbox" checked={c.topPartner} onChange={(e) => field("topPartner")(e.target.checked)} />
            Top 25 Vertriebspartner
          </label>
          <label className="ck">
            <input type="checkbox" checked={c.topClient} onChange={(e) => field("topClient")(e.target.checked)} />
            Top 50 Mandanten
          </label>
        </div>

        <details className="wide">
          <summary className="tiny">Zusatzfelder (Alter, Beruf, Einkommen)</summary>
          <div className="r3">
            <TextField label="Alter" value={c.age} maxLength={20} onCommit={field("age")} />
            <TextField label="Beruf" value={c.job} maxLength={80} onCommit={field("job")} />
            <TextField label="Einkommen" value={c.income} maxLength={40} onCommit={field("income")} />
          </div>
        </details>
      </div>

      {c.history.length > 0 && (
        <div className="hist">
          <h3 className="fl">Verlauf</h3>
          <ul>
            {c.history.slice(-12).reverse().map((e, i) => (
              <li key={`${e.date}-${i}`}>{fmtShort(e.date)} · {e.text}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="dlg-f">
        {confirming ? (
          <>
            <span className="tiny" style={{ fontWeight: 600 }}>„{shownName(c)}“ endgültig löschen?</span>
            <button
              type="button" className="btn sm danger"
              onClick={() => {
                store.deleteContact(c.id);
                props.onDeleted(shownName(c));
              }}
            >
              Ja, löschen
            </button>
            <button type="button" className="btn sec sm" onClick={() => setConfirming(false)}>Abbrechen</button>
          </>
        ) : (
          <button type="button" className="btn sec sm crit" onClick={() => setConfirming(true)}>Kontakt löschen</button>
        )}
      </div>
    </dialog>
  );
}

/** Größer ist fast immer ein Export mit Fotos. */
const MAX_FILE = 20 * 1024 * 1024;

function ImportDialog(props: {
  contacts: readonly Contact[]; left: number | null; upgrade: PlanId | null; onClose: () => void; onDone: (n: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [preview, setPreview] = useState<{ rows: ParsedContact[]; source: string } | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const have = new Set(props.contacts.map((c) => nameKey(c.name)));
  const fresh = preview ? preview.rows.filter((r) => !have.has(nameKey(r.name))) : [];
  const known = preview ? preview.rows.length - fresh.length : 0;
  // Tarifgrenze: übernommen werden höchstens so viele, wie noch frei sind.
  const take = props.left === null ? fresh.length : Math.min(fresh.length, props.left);

  const show = (rows: ParsedContact[], source: string) => {
    if (!rows.length) {
      setPreview(null);
      setMsg("Keine Namen erkannt.");
      return;
    }
    setMsg("");
    setPreview({ rows, source });
  };
  const readFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE) {
      setPreview(null);
      setMsg("Die Datei ist größer als 20 MB. Exportier die Kontakte bitte ohne Fotos.");
      return;
    }
    setMsg(`Lese ${f.name} …`);
    try {
      show(parseContacts(await f.text(), f.name), f.name);
    } catch {
      setPreview(null);
      setMsg("Die Datei ließ sich nicht lesen.");
    }
  };

  return (
    <dialog ref={ref} className="dlg narrow" aria-labelledby="imp-title" onClose={props.onClose}>
      <div className="ch">
        <h2 id="imp-title">Kontakte importieren</h2>
        <button type="button" className="icb" style={{ marginLeft: "auto" }} aria-label="Schließen" onClick={() => ref.current?.close()}>✕</button>
      </div>
      <div style={{ padding: "14px 16px 16px" }}>
        <p className="tiny muted" style={{ marginTop: 0 }}>
          Geht mit vCard (.vcf) und CSV aus dem Telefonbuch oder mit einer einfachen Liste, ein Name pro Zeile.
          WhatsApp nutzt dein Telefonbuch und hat keine eigene Liste zum Exportieren. iPhone: Kontakte → Listen →
          Alle Kontakte → Exportieren. Android: Kontakte → Einstellungen → Exportieren, oder contacts.google.com.
        </p>
        <label className="fl">
          Datei wählen
          <input type="file" accept=".vcf,.csv,.txt,text/vcard,text/csv,text/plain" onChange={(e) => readFile(e.target.files?.[0])} />
        </label>
        <label className="fl" style={{ marginTop: 11 }}>
          oder Namen einfügen, einer pro Zeile
          <textarea value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
          <button
            type="button" className="btn sec"
            onClick={() => {
              const t = text.trim();
              if (!t) {
                setPreview(null);
                setMsg("Wähl zuerst eine Datei oder füg Namen ein.");
                return;
              }
              show(parseContacts(t), "der Eingabe");
            }}
          >
            Prüfen
          </button>
          {msg && <span role="status" className="tiny muted">{msg}</span>}
        </div>
        {preview && (
          <div className="impbox" role="status">
            <b>{num(preview.rows.length)} {preview.rows.length === 1 ? "Name" : "Namen"} aus {preview.source} gelesen</b>
            <div className="tiny muted">
              {num(fresh.length)} neu{known ? `, ${num(known)} schon vorhanden (werden übersprungen)` : ""}
            </div>
            {fresh.length > 0 && (
              <>
                <ul>
                  {fresh.slice(0, 12).map((r, i) => <li key={`${r.name}-${i}`}>{r.name}</li>)}
                  {fresh.length > 12 && <li>… und {num(fresh.length - 12)} weitere</li>}
                </ul>
                {take < fresh.length && (
                  <p className="tiny limit-t">
                    {take
                      ? `Dein Tarif erlaubt noch ${contacts1(take)}. Übernommen werden die ersten ${num(take)} der Liste.`
                      : "Dein Tarif erlaubt keine weiteren Kontakte. Bestehende bleiben, für neue brauchst du einen höheren Tarif."}
                    {props.upgrade && <>{" "}<Link href={upgradeHref(null, props.upgrade)}>Tarife ansehen</Link></>}
                  </p>
                )}
                {take > 0 && (
                  <button type="button" className="btn" onClick={() => props.onDone(store.importContacts(fresh, take))}>
                    {take < fresh.length ? `${num(take)} von ${num(fresh.length)} übernehmen` : `${contacts1(fresh.length)} übernehmen`}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
