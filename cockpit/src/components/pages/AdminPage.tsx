"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Card, Empty, Kpi } from "@/components/ui";
import { ACCOUNTS_ENABLED } from "@/lib/account/config";
import { refreshMe } from "@/lib/account/api";
import {
  addGrant, adminAudit, adminCoupons, adminFlags, adminMetrics, adminSettings, adminUsers, createCoupon,
  deactivateCoupon, removeGrant, saveSettings, setFlag, setOverride,
  type AdminCoupon, type AdminUser, type AppSettings,
} from "@/lib/account/admin";
import { useSession } from "@/lib/account/session";
import { euros, FEATURE_IDS, FEATURES, PLAN_ORDER, PLANS, type Feature, type PlanId } from "@/lib/plans/config";
import { PlanBadge } from "../plan/Gate";

type Tab = "kennzahlen" | "nutzer" | "gutscheine" | "funktionen" | "betrieb" | "protokoll";
const TABS: { id: Tab; name: string }[] = [
  { id: "kennzahlen", name: "Kennzahlen" },
  { id: "nutzer", name: "Nutzer" },
  { id: "gutscheine", name: "Gutscheine" },
  { id: "funktionen", name: "Funktionen" },
  { id: "betrieb", name: "Betrieb" },
  { id: "protokoll", name: "Protokoll" },
];

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("de-DE") : "–");
const fmtTime = (iso: string) => new Date(iso).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });

/** Lädt einmal und auf Wunsch erneut; Fehler stehen als Satz da, nie als Absturz. */
function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (d) => {
        if (!live) return;
        setData(d);
        setError(null);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [load, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload };
}

function Loading({ error, children }: { error: string | null; children: ReactNode }) {
  if (error) return <p className="form-msg bad" role="alert">{error}</p>;
  return <>{children}</>;
}

function Metrics() {
  const { data, error } = useLoad(adminMetrics);
  return (
    <Loading error={error}>
      {!data ? <p className="tiny muted">Lade Kennzahlen…</p> : (
        <>
          <div className="kpis">
            <Kpi label="MRR" value={euros(data.mrr)} sub="monatlich wiederkehrend" />
            <Kpi label="ARR" value={euros(data.arr)} sub="MRR × 12" />
            <Kpi label="Zahlende Kunden" value={String(data.payingCustomers)} sub={`${data.trialing} im Test · ${data.pastDue} mit Zahlungsproblem`} />
            <Kpi
              label="Churn 30 Tage"
              value={data.churn30 == null ? "–" : `${(data.churn30 * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %`}
              sub={`${data.canceled30} Kündigungen auf ${data.startOfPeriod} Abos am Anfang`}
            />
          </div>
          <Card title="Abos nach Tarif" sub={`${data.accounts} Konten, davon ${data.newAccounts30} neu in 30 Tagen`} className="mt">
            <ul className="simple">
              {PLAN_ORDER.map((p) => <li key={p}><span><PlanBadge plan={p} /></span><small>{data.byPlan[p] ?? 0} aktiv</small></li>)}
            </ul>
          </Card>
          <p className="tiny muted">MRR nach Listenpreis, ohne Rabatte und Steuern; Jahresabos zählen mit einem Zwölftel. Testphasen und Freischaltungen zählen nicht als Umsatz. Kündigungsquote: Wer vor 30 Tagen zahlte und inzwischen gekündigt ist, geteilt durch alle, die vor 30 Tagen zahlten (Näherung). Quelle sind die Abos in der Datenbank, die Stripe per Webhook pflegt; verbindliche Umsätze stehen in Stripe.</p>
        </>
      )}
    </Loading>
  );
}

function GrantForm({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const [plan, setPlan] = useState<PlanId | "">("premium");
  const [days, setDays] = useState("90");
  const [reason, setReason] = useState("Beta-Zugang");
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(days);
    const until = days.trim() === "" ? null : new Date(Date.now() + n * 86_400_000).toISOString();
    if (!reason.trim()) return setMsg("Bitte einen Grund angeben. Er steht im Protokoll.");
    try {
      await addGrant({ userId: user.id, plan: plan || null, features: [], until, reason: reason.trim() });
      setMsg(null);
      onDone();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  return (
    <form className="adm-form" onSubmit={submit}>
      <label className="fl">Tarif
        <select value={plan} onChange={(e) => setPlan(e.target.value as PlanId)}>
          {PLAN_ORDER.filter((p) => p !== "free").map((p) => <option key={p} value={p}>{PLANS[p].name}</option>)}
        </select>
      </label>
      <label className="fl">Tage (leer = unbefristet)
        <input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(e.target.value)} />
      </label>
      <label className="fl grow">Grund
        <input type="text" value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} />
      </label>
      <button type="submit" className="btn sm">Freischalten</button>
      {msg && <p className="form-msg bad" role="alert">{msg}</p>}
    </form>
  );
}

function UserRow({ u, onChange }: { u: AdminUser; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setMsg(null);
      onChange();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <li className="adm-user">
      <button type="button" className="adm-user-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="adm-mail">{u.email}</span>
        <PlanBadge plan={u.plan} />
        <small>{u.status}{u.periodEnd ? ` bis ${fmtDate(u.periodEnd)}` : ""}{u.cancelAtPeriodEnd ? " · gekündigt" : ""}</small>
      </button>
      {open && (
        <div className="adm-user-b">
          <p className="tiny muted">Konto seit {fmtDate(u.createdAt)} · ID {u.id}</p>
          <h4>Freischaltungen</h4>
          {u.grants.length ? (
            <ul className="simple">
              {u.grants.map((g) => (
                <li key={g.id}>
                  <span>{g.plan ? PLANS[g.plan].name : g.features.map((f) => FEATURES[f].name).join(", ")} · {g.reason}</span>
                  <small>{g.until ? `bis ${fmtDate(g.until)}` : "unbefristet"}</small>
                  <button type="button" className="btn sec sm" onClick={() => act(() => removeGrant(g.id, "manuell entfernt"))}>Entfernen</button>
                </li>
              ))}
            </ul>
          ) : <p className="tiny muted">Keine.</p>}
          <GrantForm user={u} onDone={onChange} />
          <h4>Ausnahmen je Funktion</h4>
          <div className="adm-ovr">
            {FEATURE_IDS.map((f) => {
              const v = u.overrides[f];
              return (
                <label key={f} className="fl">
                  {FEATURES[f].name}
                  <select
                    value={v === undefined ? "" : v ? "on" : "off"}
                    onChange={(e) => act(() => setOverride({ userId: u.id, feature: f, value: e.target.value === "" ? null : e.target.value === "on", reason: "Ausnahme im Admin-Bereich" }))}
                  >
                    <option value="">nach Tarif</option>
                    <option value="on">immer an</option>
                    <option value="off">immer aus</option>
                  </select>
                </label>
              );
            })}
          </div>
          {msg && <p className="form-msg bad" role="alert">{msg}</p>}
        </div>
      )}
    </li>
  );
}

function Users() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const load = useCallback(() => adminUsers(query), [query]);
  const { data, error, reload } = useLoad(load);
  return (
    <>
      <form className="adm-search" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
        <label className="fl grow">E-Mail oder Konto-ID
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="name@firma.de" />
        </label>
        <button type="submit" className="btn sm">Suchen</button>
      </form>
      <Loading error={error}>
        {!data ? <p className="tiny muted">Lade Konten…</p> : data.users.length ? (
          <ul className="adm-users">{data.users.map((u) => <UserRow key={u.id} u={u} onChange={reload} />)}</ul>
        ) : <Empty title="Keine Treffer">Kein Konto passt zur Suche.</Empty>}
      </Loading>
    </>
  );
}

function Coupons() {
  const { data, error, reload } = useLoad(adminCoupons);
  const [form, setForm] = useState({ code: "", kind: "percent", value: "20", duration: "once" as AdminCoupon["duration"], months: "3", max: "", expires: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = Number(form.value);
    if (!/^[A-Z0-9-]{3,32}$/.test(form.code)) return setMsg("Code: 3 bis 32 Zeichen, nur Großbuchstaben, Ziffern und Bindestrich.");
    if (!(v > 0) || (form.kind === "percent" && v > 100)) return setMsg("Rabatt prüfen: Prozent zwischen 1 und 100, Betrag größer 0.");
    try {
      await createCoupon({
        code: form.code,
        percentOff: form.kind === "percent" ? v : null,
        amountOff: form.kind === "amount" ? Math.round(v * 100) : null,
        duration: form.duration,
        months: form.duration === "repeating" ? Number(form.months) || 1 : null,
        maxRedemptions: form.max ? Number(form.max) : null,
        expiresAt: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null,
      });
      setMsg(null);
      setForm({ ...form, code: "" });
      reload();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  return (
    <>
      <Card title="Neuer Gutschein" sub="Wird in Stripe als Gutschein mit Aktionscode angelegt.">
        <form className="adm-form cb" onSubmit={submit}>
          <label className="fl">Code<input type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="START20" /></label>
          <label className="fl">Art
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="percent">Prozent</option><option value="amount">Betrag in Euro</option>
            </select>
          </label>
          <label className="fl">Rabatt<input type="number" min={1} step="any" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>
          <label className="fl">Dauer
            <select value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value as AdminCoupon["duration"] })}>
              <option value="once">einmalig</option><option value="repeating">mehrere Monate</option><option value="forever">dauerhaft</option>
            </select>
          </label>
          {form.duration === "repeating" && <label className="fl">Monate<input type="number" min={1} max={36} value={form.months} onChange={(e) => setForm({ ...form, months: e.target.value })} /></label>}
          <label className="fl">Höchstens (leer = ohne)<input type="number" min={1} value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} /></label>
          <label className="fl">Gültig bis<input type="date" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} /></label>
          <button type="submit" className="btn sm">Anlegen</button>
          {msg && <p className="form-msg bad" role="alert">{msg}</p>}
        </form>
      </Card>
      <Loading error={error}>
        {!data ? <p className="tiny muted">Lade Gutscheine…</p> : (
          <Card title="Gutscheine" sub={`${data.coupons.filter((c) => c.active).length} aktiv`} className="mt">
            {data.coupons.length ? (
              <ul className="simple">
                {data.coupons.map((c) => (
                  <li key={c.id}>
                    <span><b>{c.code}</b> · {c.percentOff != null ? `${c.percentOff} %` : euros(c.amountOff ?? 0)} {c.duration === "once" ? "einmalig" : c.duration === "forever" ? "dauerhaft" : `für ${c.months} Monate`}</span>
                    <small>{c.redemptions}{c.maxRedemptions ? ` / ${c.maxRedemptions}` : ""} eingelöst · {c.active ? (c.expiresAt ? `bis ${fmtDate(c.expiresAt)}` : "aktiv") : "beendet"}</small>
                    {c.active && <button type="button" className="btn sec sm" onClick={() => deactivateCoupon(c.id).then(reload, (e: Error) => setMsg(e.message))}>Beenden</button>}
                  </li>
                ))}
              </ul>
            ) : <Empty title="Noch keine Gutscheine">Lege oben den ersten an.</Empty>}
          </Card>
        )}
      </Loading>
    </>
  );
}

function Flags() {
  const { data, error, reload } = useLoad(adminFlags);
  const [msg, setMsg] = useState<string | null>(null);
  const state = (f: Feature) => data?.flags.find((x) => x.feature === f);
  return (
    <Loading error={error}>
      <p className="tiny muted">Ein ausgeschalteter Schalter nimmt die Funktion für alle heraus, unabhängig vom Tarif. Gedacht für Notfälle und schrittweise Starts. Daten bleiben erhalten.</p>
      {!data ? <p className="tiny muted">Lade Schalter…</p> : (
        <ul className="adm-flags">
          {FEATURE_IDS.map((f) => {
            const on = state(f)?.enabled ?? true;
            return (
              <li key={f}>
                <span><b>{FEATURES[f].name}</b><small>{f}</small></span>
                <button
                  type="button" role="switch" aria-checked={on} aria-label={`${FEATURES[f].name} für alle`} className="switch"
                  onClick={() => setFlag({ feature: f, enabled: !on, note: null }).then(reload, (e: Error) => setMsg(e.message))}
                ><i /></button>
              </li>
            );
          })}
        </ul>
      )}
      {msg && <p className="form-msg bad" role="alert">{msg}</p>}
    </Loading>
  );
}

function Operations() {
  const { data, error, reload } = useLoad(adminSettings);
  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cur = draft ?? data;
  return (
    <Loading error={error}>
      {!cur ? <p className="tiny muted">Lade Einstellungen…</p> : (
        <form
          className="cb adm-ops"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await saveSettings(cur);
              setDraft(null);
              setMsg({ ok: true, text: "Gespeichert und protokolliert." });
              reload();
            } catch (err) {
              setMsg({ ok: false, text: (err as Error).message });
            }
          }}
        >
          <label className="chk">
            <input type="checkbox" checked={cur.maintenance} onChange={(e) => setDraft({ ...cur, maintenance: e.target.checked })} />
            Wartungsmodus: Banner für alle, Käufe und Abgleich pausieren
          </label>
          <label className="fl">Hinweis im Banner
            <input type="text" maxLength={200} value={cur.message ?? ""} onChange={(e) => setDraft({ ...cur, message: e.target.value || null })} placeholder="Heute 22 bis 23 Uhr kurze Wartung." />
          </label>
          <label className="chk">
            <input type="checkbox" checked={cur.betaAll} onChange={(e) => setDraft({ ...cur, betaAll: e.target.checked })} />
            Offene Beta: alle angemeldeten Konten erhalten PREMIUM
          </label>
          <div className="qact"><button type="submit" className="btn" disabled={!draft}>Speichern</button></div>
          {msg && <p className={`form-msg ${msg.ok ? "ok" : "bad"}`} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
        </form>
      )}
    </Loading>
  );
}

function Audit() {
  const { data, error } = useLoad(adminAudit);
  return (
    <Loading error={error}>
      {!data ? <p className="tiny muted">Lade Protokoll…</p> : data.entries.length ? (
        <div className="scroll">
          <table>
            <thead><tr><th>Zeit</th><th>Wer</th><th>Aktion</th><th>Ziel</th><th>Details</th></tr></thead>
            <tbody>
              {data.entries.map((x) => (
                <tr key={x.id}>
                  <td>{fmtTime(x.at)}</td><td>{x.actor}</td><td>{x.action}</td><td>{x.target ?? "–"}</td>
                  <td><code className="adm-json">{JSON.stringify(x.detail)}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="Noch leer">Jede Admin-Aktion erscheint hier mit Zeit, Person und Inhalt.</Empty>}
    </Loading>
  );
}

export default function AdminPage() {
  const session = useSession();
  const [tab, setTab] = useState<Tab>("kennzahlen");
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!session) return;
    refreshMe().catch(() => undefined).finally(() => setChecked(true));
    // Nur beim Öffnen prüfen; refreshMe aktualisiert die Sitzung selbst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!ACCOUNTS_ENABLED) {
    return (
      <Card title="Verwaltung braucht den Server" sub="In dieser Fassung gibt es noch keine Konten.">
        <div className="cb">
          <p style={{ marginTop: 0 }}>Kennzahlen (MRR, ARR, Churn), Nutzer, manuelle Freischaltungen, Gutscheine, Beta-Zugänge, Funktionsschalter, Wartungsmodus und das Protokoll laufen über den Worker. Jede Aktion prüft dort, ob du Admin bist, und wird protokolliert.</p>
          <p className="tiny muted">Einrichtung: siehe VEROEFFENTLICHUNG.md, Abschnitt „Admin“.</p>
        </div>
      </Card>
    );
  }
  if (!session) {
    return <Empty title="Bitte anmelden"><Link href="/cockpit/konto">Zur Anmeldung</Link></Empty>;
  }
  if (!session.admin) {
    return (
      <Empty title={checked ? "Kein Zugriff" : "Prüfe Berechtigung…"}>
        {checked ? "Dieses Konto ist nicht als Admin eingetragen. Die Prüfung erfolgt auf dem Server." : "Einen Moment."}
      </Empty>
    );
  }
  return (
    <>
      <div className="seg adm-tabs" role="tablist" aria-label="Verwaltung">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} aria-controls="adm-panel" onClick={() => setTab(t.id)}>{t.name}</button>
        ))}
      </div>
      <section id="adm-panel" role="tabpanel" className="mt" aria-label={TABS.find((t) => t.id === tab)!.name}>
        {tab === "kennzahlen" && <Metrics />}
        {tab === "nutzer" && <Users />}
        {tab === "gutscheine" && <Coupons />}
        {tab === "funktionen" && <Flags />}
        {tab === "betrieb" && <Operations />}
        {tab === "protokoll" && <Audit />}
      </section>
    </>
  );
}
