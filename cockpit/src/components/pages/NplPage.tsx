"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  POTENTIALS, PRIORITIES, PROXIMITY, STATUSES, stageOf, statusName,
  type PotentialId, type PriorityId, type StatusId,
} from "@/lib/domain/catalog";
import {
  dueFollowUps, filterContacts, isFiltered, KANBAN, liveContacts, markContacted, nameKey, overdueFollowUps,
  QUICK_FILTERS, scheduleFollowUp, setStatus, todayList, todayReason, type Contact, type QuickFilter,
} from "@/lib/domain/contacts";
import { addDays, fmtShort, type DateStr } from "@/lib/domain/dates";
import { num } from "@/lib/domain/format";
import { NPL_GOAL } from "@/lib/domain/insights";
import { parseContacts, type ParsedContact } from "@/lib/domain/phonebook";
import { useStore, useToday } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { resetNplFilter, setNplUi, useNplUi, type NplUi } from "@/lib/store/npl-ui";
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
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [paging, setPaging] = useState({ sig: "", n: PAGE });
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
  const limit = paging.sig === sig ? paging.n : PAGE;
  const open = openId ? all.find((c) => c.id === openId) : undefined;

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
        <Kpi label="Gewonnen" value={num(won)} sub={`aus ${contacts1(live.length)} ohne „Kein Interesse“`} />
      </div>

      <section className="card" style={{ marginTop: 14 }}>
        <div className="ch">
          <h2>Wen sollte ich heute kontaktieren?</h2>
          <div className="sub">Nach Priorität, fälliger Wiedervorlage und Stillstand. Ohne „Kein Interesse“ und ohne Gewonnene.</div>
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
                {v === "table" ? "Tabelle" : "Kanban"}
              </button>
            ))}
          </div>
          <button type="button" className="btn sec sm" onClick={() => setImporting(true)}>Importieren</button>
        </div>

        <QuickAdd
          onAdded={(name, duplicate) =>
            setNotice(duplicate ? `„${name}“ steht jetzt in der Liste. Den Namen gab es schon einmal.` : `„${name}“ steht jetzt in der Liste.`)}
          names={all}
        />
        {notice && <p role="status" className="tiny npl-msg">{notice}</p>}

        <Filters ui={ui} />

        {!rows.length ? (
          all.length ? (
            <Empty title="Kein Treffer">Kein Kontakt passt zu diesen Filtern.</Empty>
          ) : (
            <Empty title="Noch keine Kontakte">Trag Namen oben ein oder importier dein Telefonbuch. Ziel sind mindestens {NPL_GOAL}.</Empty>
          )
        ) : ui.view === "kanban" ? (
          <Kanban rows={rows} today={today} onOpen={setOpenId} />
        ) : (
          <>
            <ContactTable rows={rows.slice(0, limit)} today={today} onOpen={setOpenId} />
            {rows.length > limit && (
              <div style={{ padding: "12px 14px" }}>
                <button type="button" className="btn sec sm" onClick={() => setPaging({ sig, n: limit + PAGE })}>
                  Weitere {num(Math.min(PAGE, rows.length - limit))} anzeigen
                </button>
                <span className="tiny muted" style={{ marginLeft: 10 }}>{num(rows.length - limit)} noch nicht angezeigt</span>
              </div>
            )}
          </>
        )}
      </section>

      {open && (
        <ContactDialog
          key={open.id} contact={open} today={today}
          onClose={() => setOpenId(null)}
          onDeleted={(name) => {
            setOpenId(null);
            setNotice(`„${name}“ wurde gelöscht.`);
          }}
        />
      )}
      {importing && (
        <ImportDialog
          contacts={all}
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
function QuickAdd({ names, onAdded }: { names: readonly Contact[]; onAdded: (name: string, duplicate: boolean) => void }) {
  const [name, setName] = useState("");
  const [reach, setReach] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const commit = () => {
    const n = name.trim();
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
        ref={nameRef} type="text" placeholder="Name" aria-label="Name" maxLength={120}
        value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onKey}
      />
      <input
        type="text" placeholder="Telefon oder @profil" aria-label="Kontaktmöglichkeit" maxLength={200}
        value={reach} onChange={(e) => setReach(e.target.value)} onKeyDown={onKey}
      />
      <button type="button" className="btn" onClick={commit}>Hinzufügen</button>
      <span className="tiny muted">Enter speichert und springt zurück zum Namen.</span>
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

function ContactTable({ rows, today, onOpen }: { rows: readonly Contact[]; today: DateStr; onOpen: (id: string) => void }) {
  return (
    <div className="scroll">
      <table className="npl">
        <thead>
          <tr>
            <th>Name</th>
            <th>Kontakt</th>
            <th>Potenzial</th>
            <th>Nähe</th>
            <th>Priorität</th>
            <th>Status</th>
            <th>Letzter Kontakt</th>
            <th>Nächster Schritt</th>
            <th>Follow-up</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const late = Boolean(c.followUp) && c.followUp < today && c.status !== "nein";
            return (
              <tr key={c.id}>
                <td>
                  <button type="button" className="nmbtn" onClick={() => onOpen(c.id)}>{shownName(c)}</button>
                  {c.topPartner && <span className="pill au" title="Top 25 Vertriebspartner">VP25</span>}
                  {c.topClient && <span className="pill t" title="Top 50 Mandanten">M50</span>}
                </td>
                <td className="tiny">{c.reach || "–"}</td>
                <td className="tiny">{potentialName(c.potential)}</td>
                <td className="tiny">{c.proximity || "–"}</td>
                <td><span className={c.priority === "hoch" ? "pill au" : "pill n"}>{priorityName(c.priority)}</span></td>
                <td><span className={statusPill(c.status)}>{statusName(c.status)}</span></td>
                <td className="tiny">{c.lastContact ? fmtShort(c.lastContact) : "–"}</td>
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
function ContactDialog(props: { contact: Contact; today: DateStr; onClose: () => void; onDeleted: (name: string) => void }) {
  const { contact: c, today } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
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
        <Select
          label="Potenzial" value={c.potential} options={POTENTIALS.map((p) => [p.id, p.name] as const)}
          onChange={(v) => field("potential")(v as PotentialId)}
        />
        <Select
          label="Kontaktnähe" value={c.proximity} options={[["", "–"], ...PROXIMITY.map((n) => [n, n] as const)]}
          onChange={(v) => field("proximity")(v as Contact["proximity"])}
        />
        <Select
          label="Priorität" value={c.priority} options={PRIORITIES.map((p) => [p.id, p.name] as const)}
          onChange={(v) => field("priority")(v as PriorityId)}
        />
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

        <div className="wide qact" role="group" aria-label="Schnellaktionen">
          <button type="button" className="btn sec sm" onClick={() => up((x) => markContacted(x, today))}>Heute kontaktiert</button>
          <button type="button" className="btn sec sm" onClick={() => up((x) => scheduleFollowUp(x, addDays(today, 7), today))}>In 7 Tagen wieder</button>
          <button type="button" className="btn sec sm" onClick={() => up((x) => scheduleFollowUp(x, addDays(today, 30), today))}>In 30 Tagen wieder</button>
          <button type="button" className="btn gold sm" disabled={c.status === "termin"} onClick={() => up((x) => setStatus(x, "termin", today))}>
            Termin vereinbart
          </button>
          <button type="button" className="btn gold sm" disabled={c.status === "gewonnen"} onClick={() => up((x) => setStatus(x, "gewonnen", today))}>
            Gewonnen
          </button>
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

function ImportDialog(props: { contacts: readonly Contact[]; onClose: () => void; onDone: (n: number) => void }) {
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
                <button type="button" className="btn" onClick={() => props.onDone(store.importContacts(fresh))}>
                  {contacts1(fresh.length)} übernehmen
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
