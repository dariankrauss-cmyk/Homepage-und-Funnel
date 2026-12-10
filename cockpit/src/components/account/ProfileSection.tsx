"use client";

/**
 * Persönliches Profil auf der Seite Konto: Visitenkarte und Bereiche
 * (Widgets). Jede Person entscheidet selbst, welche Bereiche sie braucht;
 * ausgeblendete Bereiche behalten ihre Angaben. Alles liegt nur auf diesem
 * Gerät und ist nur hier zu sehen.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Card, DateField, Modal, NoteField, TextField } from "@/components/ui";
import { Sortable } from "@/components/Sortable";
import { Skeleton } from "@/components/Skeleton";
import {
  fieldsOf, filledIn, fmtDate, fullName, initials, moveWidget, PERMITS, PROFILE_WIDGETS, profileLink, setWidgetHidden, sinceLabel,
  type Profile, type ProfileField, type ProfileWidgetId,
} from "@/lib/domain/profile";
import type { DateStr } from "@/lib/domain/dates";
import { useStore, useToday } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { prefs, profileWidgetsOf, setProfileWidgets, usePrefs } from "@/lib/store/prefs";

const LOCK = (
  <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

const INPUT_TYPE = { email: "email", tel: "tel", url: "url" } as const;

/** Ein Eingabefeld je Art: Zeile, Datum oder mehrzeilig. */
function FieldInput({ f, profile }: { f: ProfileField; profile: Profile }) {
  const value = profile[f.id] ?? "";
  const save = (v: string) => store.setProfileField(f.id, v);
  if (f.kind === "date") return <DateField label={f.label} value={value} onCommit={save} />;
  if (f.kind === "long") {
    return (
      <label className="fl pf-long">
        {f.label}
        <NoteField label={f.label} initial={value} placeholder={"placeholder" in f ? f.placeholder : undefined} onSave={save} />
      </label>
    );
  }
  return (
    <TextField
      label={f.label} value={value} onCommit={save} maxLength={f.max}
      type={f.kind in INPUT_TYPE ? INPUT_TYPE[f.kind as keyof typeof INPUT_TYPE] : "text"}
      autoComplete={"autoComplete" in f ? f.autoComplete : "off"}
      placeholder={"placeholder" in f ? f.placeholder : f.kind === "social" ? "Adresse oder @Name" : undefined}
    />
  );
}

/** Eine Angabe zum Lesen: Datum ausgeschrieben, Links nur, wenn sie sicher sind. */
function FieldValue({ f, value, today }: { f: ProfileField; value: string; today: DateStr }) {
  if (f.kind === "date") {
    const since = f.id === "since" ? sinceLabel(value, today) : null;
    return <>{fmtDate(value)}{since && <span className="muted"> · {since}</span>}</>;
  }
  if (f.kind === "long") return <span className="pf-text">{value}</span>;
  const href = profileLink(f.id, value);
  if (!href) return <>{value}</>;
  const external = href.startsWith("http");
  return <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{value}</a>;
}

function Permits({ profile, edit }: { profile: Profile; edit: boolean }) {
  const chosen = profile.permits ?? [];
  if (!edit) {
    return (
      <ul className="pf-permits">
        {PERMITS.filter((p) => chosen.includes(p.id)).map((p) => <li key={p.id} className="pill t">{p.label} <span className="pf-pw">{p.what}</span></li>)}
      </ul>
    );
  }
  return (
    <div className="fl">
      <span id="pf-permits-l">Erlaubnisse</span>
      <div className="pf-permit-pick" role="group" aria-labelledby="pf-permits-l">
        {PERMITS.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <button
              key={p.id} type="button" className="chip" aria-pressed={on}
              onClick={() => store.setProfilePermits(on ? chosen.filter((x) => x !== p.id) : [...chosen, p.id])}
            >
              <span aria-hidden="true">{on ? "✓" : "+"}</span> {p.label} <span className="pf-pw">{p.what}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Angaben eines Bereichs zum Lesen; leere Felder fehlen. */
function ReadList({ widget, profile, today }: { widget: ProfileWidgetId; profile: Profile; today: DateStr }) {
  const rows = fieldsOf(widget).filter((f) => profile[f.id]);
  return (
    <>
      {widget === "zulassung" && profile.permits?.length ? <Permits profile={profile} edit={false} /> : null}
      {rows.length > 0 && (
        <dl className="pf-dl">
          {rows.map((f) => (
            <div key={f.id} className={f.kind === "long" ? "wide" : undefined}>
              <dt>{f.label}</dt>
              <dd><FieldValue f={f} value={profile[f.id]!} today={today} /></dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

function WidgetCard(props: { id: ProfileWidgetId; profile: Profile; today: DateStr; onHide: () => void }) {
  const { id, profile, today } = props;
  const def = PROFILE_WIDGETS[id];
  const n = filledIn(profile, id);
  const [edit, setEdit] = useState(false);
  const action = edit ? "Fertig" : n ? "Bearbeiten" : "Ausfüllen";
  return (
    <Card
      title={def.name} className={`pf-w${edit ? " editing" : ""}`}
      sub={n ? `${n} ${n === 1 ? "Angabe" : "Angaben"}` : undefined}
      extra={
        <div className="pf-w-act">
          <button
            type="button" id={`pf-act-${id}`} className="btn sec sm" aria-expanded={edit} aria-label={`${action}: ${def.name}`}
            onClick={() => setEdit(!edit)}
          >
            {action}
          </button>
          <button type="button" className="icb pf-hide" title="Bereich ausblenden, Angaben bleiben" aria-label={`${def.name} ausblenden`} onClick={props.onHide}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="8" cy="8" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
              <path d="M3 13 13 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      }
    >
      <div className="cb">
        {edit ? (
          <div className="pf-form">
            {id === "zulassung" && <Permits profile={profile} edit />}
            {fieldsOf(id).map((f) => (
              <div key={f.id} className={f.kind === "long" ? "wide" : undefined}><FieldInput f={f} profile={profile} /></div>
            ))}
          </div>
        ) : n ? (
          <ReadList widget={id} profile={profile} today={today} />
        ) : (
          <p className="pf-empty">Noch leer: {def.desc}.</p>
        )}
      </div>
    </Card>
  );
}

/** Visitenkarte: Name, Tätigkeit, Unternehmen. Ist sie leer, stehen die Felder gleich offen. */
function IdentityCard({ profile, onCustomize }: { profile: Profile; onCustomize: () => void }) {
  // Ist die Visitenkarte beim Öffnen der Seite leer, stehen die Felder offen.
  // Der Zustand gilt ab dann: Die erste Eingabe klappt das Formular nicht zu.
  const [edit, setEdit] = useState(() => filledIn(profile, null) === 0);
  const name = fullName(profile);
  const line = [profile.role, profile.company].filter(Boolean).join(" · ");
  return (
    <section className="card pf-id" aria-label="Visitenkarte">
      <div className="pf-id-main">
        <span className="pf-avatar" aria-hidden="true">
          {initials(profile) || (
            <svg width="26" height="26" viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M4 20c1.4-3.6 4.4-5.5 8-5.5s6.6 1.9 8 5.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          )}
        </span>
        <div className="pf-id-t">
          <h2>{name || "Dein Profil"}</h2>
          <p className="pf-role">{line || `${name ? "" : "Name, "}Tätigkeit und Unternehmen fehlen noch.`}</p>
          <p className="pf-private">{LOCK} Nur für dich sichtbar, gespeichert in diesem Browser</p>
        </div>
        <div className="pf-id-act">
          <button type="button" className="btn sec sm" aria-expanded={edit} aria-label={`${edit ? "Fertig" : "Bearbeiten"}: Visitenkarte`} onClick={() => setEdit(!edit)}>
            {edit ? "Fertig" : "Bearbeiten"}
          </button>
          <button type="button" className="btn sec sm" onClick={onCustomize}>Bereiche anpassen</button>
        </div>
      </div>
      {edit && (
        <div className="cb pf-form pf-id-form">
          {fieldsOf(null).map((f) => <div key={f.id}><FieldInput f={f} profile={profile} /></div>)}
        </div>
      )}
    </section>
  );
}

function Customize({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const p = usePrefs();
  const list = profileWidgetsOf(p);
  const done = useRef<HTMLButtonElement>(null);
  const reset = () => {
    prefs.set((x) => ({ ...x, profileWidgets: null }));
    // Der Knopf ist danach gesperrt; der Fokus geht auf „Fertig“ statt verloren.
    done.current?.focus();
  };
  return (
    <Modal title="Bereiche anpassen" onClose={onClose}>
      <div className="cb">
        <p className="tiny muted" style={{ marginTop: 0 }}>
          Der Haken blendet einen Bereich ein oder aus; ausgeblendete Bereiche behalten ihre Angaben. Reihenfolge am Griff oder mit den Pfeilen.
        </p>
        <Sortable
          label="Reihenfolge der Profil-Bereiche"
          items={list}
          keyOf={(w) => w.id}
          nameOf={(w) => PROFILE_WIDGETS[w.id].name}
          onMove={(from, to) => setProfileWidgets((l) => moveWidget(l, from, to))}
          render={(w) => {
            const n = filledIn(profile, w.id);
            return (
              <label className="tile-row">
                <input type="checkbox" checked={!w.hidden} onChange={() => setProfileWidgets((l) => setWidgetHidden(l, w.id, !w.hidden))} />
                <span>
                  <b>{PROFILE_WIDGETS[w.id].name}</b>
                  <small>{PROFILE_WIDGETS[w.id].desc}</small>
                </span>
                {n > 0 && <span className="pill n">{n} {n === 1 ? "Angabe" : "Angaben"}</span>}
              </label>
            );
          }}
        />
        <div className="dlg-f" style={{ padding: "14px 0 0" }}>
          <button type="button" className="btn sec" disabled={p.profileWidgets == null} onClick={reset}>
            Vorschlag wiederherstellen
          </button>
          <button ref={done} type="button" className="btn" onClick={onClose}>Fertig</button>
        </div>
      </div>
    </Modal>
  );
}

export function ProfileSection() {
  const s = useStore();
  const today = useToday();
  const p = usePrefs();
  const [customize, setCustomize] = useState(false);
  const [hiddenNow, setHiddenNow] = useState<ProfileWidgetId | null>(null);
  // Ein- und Ausblenden entfernt den Knopf, der gerade den Fokus hat.
  // Danach landet der Fokus auf dem passenden neuen Knopf statt am Seitenanfang.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    document.getElementById(target)?.focus();
  });
  if (!s || !today) return <Skeleton rows={1} />;
  const profile = s.state.data.profile;
  const list = profileWidgetsOf(p);
  const shown = list.filter((w) => !w.hidden);
  const hidden = list.filter((w) => w.hidden);
  const show = (id: ProfileWidgetId) => {
    setProfileWidgets((l) => setWidgetHidden(l, id, false));
    setHiddenNow(null);
    focusNext.current = `pf-act-${id}`;
  };
  let note: ReactNode = null;
  if (hiddenNow && list.find((w) => w.id === hiddenNow)?.hidden) {
    note = (
      <p className="pf-note" role="status">
        „{PROFILE_WIDGETS[hiddenNow].name}“ ausgeblendet, die Angaben bleiben gespeichert.{" "}
        <button type="button" id="pf-undo" className="linkbtn" aria-label={`Wieder einblenden: ${PROFILE_WIDGETS[hiddenNow].name}`} onClick={() => show(hiddenNow)}>
          Wieder einblenden
        </button>
      </p>
    );
  }
  return (
    <div className="pf" id="profil">
      <IdentityCard profile={profile} onCustomize={() => setCustomize(true)} />
      {note}
      {shown.length > 0 ? (
        <div className="pf-grid">
          {shown.map((w) => (
            <WidgetCard
              key={w.id} id={w.id} profile={profile} today={today}
              onHide={() => {
                setProfileWidgets((l) => setWidgetHidden(l, w.id, true));
                setHiddenNow(w.id);
                focusNext.current = "pf-undo";
              }}
            />
          ))}
        </div>
      ) : (
        <p className="pf-none">Alle Bereiche sind ausgeblendet. Wähl unten, was du brauchst.</p>
      )}
      {hidden.length > 0 && (
        <div className="pf-add" role="group" aria-label="Ausgeblendete Bereiche">
          <span className="pf-add-l">Weitere Bereiche</span>
          {hidden.map((w) => {
            const n = filledIn(profile, w.id);
            const count = n > 0 ? `${n} ${n === 1 ? "Angabe" : "Angaben"}` : "";
            const name = PROFILE_WIDGETS[w.id].name;
            return (
              <button key={w.id} type="button" className="chip" aria-label={`${name}${count ? ` (${count})` : ""} einblenden`} onClick={() => show(w.id)}>
                <span aria-hidden="true">+</span> {name}
                {count && <span className="pf-add-n">({count})</span>}
              </button>
            );
          })}
        </div>
      )}
      {customize && <Customize profile={profile} onClose={() => setCustomize(false)} />}
    </div>
  );
}
