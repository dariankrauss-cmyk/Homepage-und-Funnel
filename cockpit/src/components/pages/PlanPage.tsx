"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { LimitMeter, PlanBadge } from "@/components/plan/Gate";
import { LegalLinks } from "@/components/LegalLinks";
import { ACCOUNTS_ENABLED } from "@/lib/account/config";
import { checkout, invoices, portal, refreshMe, type Invoice, type Me } from "@/lib/account/api";
import { useSession } from "@/lib/account/session";
import { num } from "@/lib/domain/format";
import {
  FEATURES, PLANS, PLAN_ORDER, RECOMMENDED_PLAN, RESOURCES, SELLABLE, euros, isSoon, planFeatures, planLimits,
  type Feature, type PlanId, type Resource,
} from "@/lib/plans/config";
import { planDiff } from "@/lib/plans/entitlements";
import { PLAN_SOURCE, useAccess } from "@/lib/plans/client";
import { simulatePlan } from "@/components/plan/TestTools";
import { useStore, useToday } from "@/lib/store/hooks";
import { currentTaskList } from "@/lib/domain/tasks";
import { useQueryParam } from "@/lib/url";

const SOLD = SELLABLE;
const STATUS: Record<string, string> = {
  active: "aktiv", trialing: "Probezeit", past_due: "Zahlung offen", canceled: "gekündigt", incomplete: "unvollständig", unpaid: "unbezahlt", none: "kein Abo",
};

function limitText(r: Resource, v: number | null) {
  return v === null ? `${RESOURCES[r].name}: unbegrenzt` : `${num(v)} ${v === 1 ? RESOURCES[r].one : RESOURCES[r].name}`;
}

export default function PlanPage() {
  const router = useRouter();
  const access = useAccess();
  const s = useStore();
  const today = useToday();
  const sess = useSession();
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [coupon, setCoupon] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [bills, setBills] = useState<Invoice[] | null>(null);
  const qPlan = useQueryParam("plan");
  const qFeature = useQueryParam("f");
  // Nach dem Bezahlen schickt Stripe hierher zurück; der Tarif kommt per Webhook.
  const done = useQueryParam("checkout");
  const want = {
    plan: qPlan && qPlan in PLANS ? (qPlan as PlanId) : null,
    feature: qFeature && qFeature in FEATURES ? (qFeature as Feature) : null,
  };
  const returned = done === "ok"
    ? "Danke! Sobald die Zahlung bestätigt ist, schaltet der Server deinen Tarif frei. Das dauert meist nur Sekunden."
    : done === "abbruch" ? "Der Kauf wurde abgebrochen. Es wurde nichts berechnet." : null;

  useEffect(() => {
    if (PLAN_SOURCE !== "server" || !sess) return;
    let live = true;
    refreshMe().then((m) => live && setMe(m)).catch(() => undefined);
    invoices().then((r) => live && setBills(r.invoices)).catch(() => live && setBills(null));
    return () => {
      live = false;
    };
  }, [sess]);

  if (!access || !s || !today) return null;
  const cur = access.ent.plan;
  const tasks = currentTaskList(s.state.data.versions, today).filter((t) => !t.archived).length;
  const contacts = s.state.data.contacts.length;

  const buy = async (plan: PlanId) => {
    setMsg(null);
    if (access.source === "test" && simulatePlan) {
      setMsg(simulatePlan(plan));
      return;
    }
    if (PLAN_SOURCE !== "server" || !ACCOUNTS_ENABLED) return;
    if (!sess) {
      router.push(`/cockpit/konto?next=${encodeURIComponent(`/cockpit/tarif?plan=${plan}`)}`);
      return;
    }
    setBusy(plan);
    try {
      const target = PLANS[plan].rank > PLANS[cur].rank && access.ent.paidPlan === "free"
        ? await checkout(plan, interval, coupon.trim())
        : await portal();
      window.location.assign(target.url);
    } catch (e) {
      setMsg((e as Error).message);
      setBusy(null);
    }
  };

  const manage = async () => {
    setBusy("portal");
    try {
      window.location.assign((await portal()).url);
    } catch (e) {
      setMsg((e as Error).message);
      setBusy(null);
    }
  };

  const canAct = access.source === "test" || (PLAN_SOURCE === "server" && ACCOUNTS_ENABLED);

  return (
    <>
      <div className="plan-head card">
        <div className="cb">
          <div className="plan-now">
            <div>
              <span className="tiny muted">Dein Tarif</span>
              <h2><PlanBadge plan={cur} /> {access.source === "beta" ? "Alle Funktionen frei" : PLANS[cur].tagline}</h2>
              <p className="tiny muted" style={{ margin: "4px 0 0" }}>{access.note}</p>
              {me && (
                <p className="tiny" style={{ margin: "6px 0 0" }}>
                  Abo: {STATUS[me.status] ?? me.status}
                  {me.interval ? `, ${me.interval === "year" ? "jährlich" : "monatlich"}` : ""}
                  {me.trialEnd ? ` · Probezeit bis ${new Date(me.trialEnd).toLocaleDateString("de-DE")}` : ""}
                  {me.periodEnd ? ` · ${me.cancelAtPeriodEnd ? "endet" : "verlängert sich"} am ${new Date(me.periodEnd).toLocaleDateString("de-DE")}` : ""}
                </p>
              )}
            </div>
            {PLAN_SOURCE === "server" && sess && me && me.plan !== "free" && (
              <button type="button" className="btn sec" disabled={busy === "portal"} onClick={manage}>Abo, Zahlung und Kündigung</button>
            )}
          </div>
          <div className="plan-usage">
            <LimitMeter resource="tasks" usage={tasks} />
            <LimitMeter resource="contacts" usage={contacts} />
          </div>
          {access.ent.limits.historyDays !== null && (
            <p className="tiny muted" style={{ margin: "10px 0 0" }}>
              Auswertungen reichen {num(access.ent.limits.historyDays)} Tage zurück. Ältere Einträge bleiben gespeichert und erscheinen nach einem Upgrade wieder.
            </p>
          )}
        </div>
      </div>

      {want.feature && (
        <div className="notice" role="status">
          <span>
            <b>{FEATURES[want.feature].name}</b>
            {isSoon(want.feature) ? " ist in Vorbereitung und kommt mit " : " ist in "}
            {want.plan ? PLANS[want.plan].name : "einem höheren Tarif"}
            {isSoon(want.feature) ? "" : " enthalten"}: {FEATURES[want.feature].value}
          </span>
        </div>
      )}
      {(msg ?? returned) && <p className="npl-msg" role="status" style={{ borderRadius: 10, marginBottom: 14 }}>{msg ?? returned}</p>}

      <div className="plan-toolbar">
        <div className="seg" role="group" aria-label="Abrechnung">
          <button type="button" aria-pressed={interval === "month"} onClick={() => setInterval("month")}>Monatlich</button>
          <button type="button" aria-pressed={interval === "year"} onClick={() => setInterval("year")}>Jährlich · 2 Monate geschenkt</button>
        </div>
        {PLAN_SOURCE === "server" && ACCOUNTS_ENABLED && (
          <label className="coupon">
            <span className="sr-only">Gutscheincode</span>
            <input type="text" value={coupon} maxLength={40} placeholder="Gutscheincode" onChange={(e) => setCoupon(e.target.value)} />
          </label>
        )}
      </div>

      <div className="plans">
        {SOLD.map((id) => {
          const p = PLANS[id];
          const own = PLANS[id].features;
          const limits = planLimits(id);
          const price = interval === "month" ? p.price.monthly : p.price.yearly;
          const isCur = id === cur;
          const highlight = want.plan === id || (!want.plan && id === RECOMMENDED_PLAN);
          const down = PLANS[id].rank < PLANS[cur].rank;
          // Angekündigte Funktionen fehlen nach einem Wechsel nicht, es gibt sie noch nicht.
          const lost = down ? planDiff(cur, id).lost.filter((f) => !isSoon(f)) : [];
          return (
            <section key={id} className={`plan${highlight ? " hl" : ""}${isCur ? " cur" : ""}`} aria-labelledby={`plan-${id}`}>
              <div className="plan-top">
                <h3 id={`plan-${id}`}><PlanBadge plan={id} /></h3>
                {highlight && !isCur && <span className="plan-tag">{want.plan === id ? "Passt zu deiner Auswahl" : "Beliebt"}</span>}
                {isCur && <span className="plan-tag cur">Dein Tarif</span>}
              </div>
              <p className="plan-line">{p.tagline}</p>
              <div className="plan-price">
                <b>{price ? euros(price) : "0 €"}</b>
                <span>{price ? (interval === "month" ? "pro Monat" : "pro Jahr") : "für immer"}</span>
              </div>
              {interval === "year" && price > 0 && <p className="tiny muted" style={{ margin: "-6px 0 8px" }}>entspricht {euros(Math.round(price / 12))} im Monat</p>}
              <ul className="plan-f">
                {id !== "free" && <li className="inh">Alles aus {PLANS[p.inherits!].name}</li>}
                {own.map((f) => (
                  <li key={f} className={isSoon(f) ? "soon" : undefined}>
                    {FEATURES[f].name}{isSoon(f) && <small> · in Vorbereitung</small>}
                  </li>
                ))}
              </ul>
              <ul className="plan-l">
                {(["tasks", "contacts", "historyDays"] as Resource[]).map((r) => <li key={r}>{limitText(r, limits[r])}</li>)}
                <li>{limits.themes === null ? "Alle Farbwelten plus eigene" : `${num(limits.themes)} Farbwelten`}</li>
              </ul>
              <div className="plan-cta">
                {isCur ? (
                  <span className="tiny muted">Aktiv</span>
                ) : canAct ? (
                  <>
                    <button type="button" className={down ? "btn sec" : "btn"} disabled={busy === id} onClick={() => buy(id)}>
                      {access.source === "test" ? `${p.name} simulieren` : down ? `Zu ${p.name} wechseln` : `${p.name} wählen`}
                    </button>
                    {down && lost.length > 0 && (
                      <p className="tiny muted">
                        Danach nicht mehr enthalten: {lost.slice(0, 4).map((f) => FEATURES[f].name).join(", ")}
                        {lost.length > 4 ? ` und ${lost.length - 4} weitere` : ""}. Deine Daten bleiben erhalten.
                      </p>
                    )}
                  </>
                ) : (
                  <span className="tiny muted">{PLAN_SOURCE === "beta" ? "Buchbar, sobald die Tarife starten" : "Zum Buchen anmelden"}</span>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <div className="plans-soon">
        {(["team", "enterprise"] as PlanId[]).map((id) => (
          <div key={id}><PlanBadge plan={id} /> <span className="tiny muted">{PLANS[id].tagline}</span></div>
        ))}
      </div>

      <Card title="Alle Funktionen im Vergleich" className="mt">
        <div className="cmp-grid" role="table" aria-label="Funktionen je Tarif">
          <div role="row" className="cmp-h">
            <span role="columnheader">Funktion</span>
            {SOLD.map((id) => <span key={id} role="columnheader">{PLANS[id].name}</span>)}
          </div>
          {PLAN_ORDER.filter((id) => SOLD.includes(id)).flatMap((id) => PLANS[id].features).map((f) => (
            <div role="row" key={f}>
              <span role="cell"><b>{FEATURES[f].name}</b><small>{FEATURES[f].value}</small></span>
              {SOLD.map((id) => {
                const has = planFeatures(id).has(f);
                const soon = has && isSoon(f);
                return (
                  <span role="cell" key={id} aria-label={soon ? "in Vorbereitung" : has ? "enthalten" : "nicht enthalten"} className={soon ? "soon" : has ? "yes" : "no"}>
                    {soon ? "folgt" : has ? "✓" : "–"}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Gut zu wissen" className="mt">
        <div className="cb faq">
          <details>
            <summary>Was passiert mit meinen Daten bei einem Wechsel?</summary>
            <p>Nichts geht verloren. Nach einem Wechsel zu einem kleineren Tarif bleiben alle Aufgaben, Kontakte und Einträge erhalten. Liegt dein Bestand über der neuen Grenze, siehst du das offen angezeigt; nur neue Einträge sind dann gesperrt, bis du unter der Grenze bist oder wieder wechselst.</p>
          </details>
          <details>
            <summary>Kann ich jederzeit kündigen?</summary>
            <p>Ja. Nach der Kündigung bleibt alles bis zum Ende der bezahlten Zeit freigeschaltet, danach gilt FREE. Ein Abo verlängert sich sonst automatisch um den gewählten Zeitraum.</p>
          </details>
          <details>
            <summary>Was passiert, wenn eine Zahlung fehlschlägt?</summary>
            <p>Du bekommst einen Hinweis und dein Zugang läuft sieben Tage weiter. In dieser Zeit kannst du die Zahlungsmethode aktualisieren.</p>
          </details>
          <details>
            <summary>Wo finde ich Rechnungen?</summary>
            <p>Mit Konto findest du alle Rechnungen hier und im Kundenportal, jeweils als PDF.</p>
          </details>
        </div>
      </Card>

      {bills && (
        <Card title="Rechnungen" className="mt">
          {bills.length ? (
            <ul className="bills">
              {bills.map((b) => (
                <li key={b.id}>
                  <span>{new Date(b.date).toLocaleDateString("de-DE")}</span>
                  <span>{b.number ?? "Rechnung"}</span>
                  <b>{(b.total / 100).toLocaleString("de-DE", { style: "currency", currency: b.currency.toUpperCase() })}</b>
                  <span className="tiny muted">{b.status === "paid" ? "bezahlt" : b.status}</span>
                  {b.pdf ? <a href={b.pdf} target="_blank" rel="noopener noreferrer">PDF</a> : <span />}
                </li>
              ))}
            </ul>
          ) : <p className="cb tiny muted" style={{ margin: 0 }}>Noch keine Rechnungen.</p>}
        </Card>
      )}
      <div className="plan-foot">
        <p className="tiny muted">Preise inklusive gesetzlicher Umsatzsteuer. Die Zahlung läuft über Stripe; Kartendaten erreichen dieses Cockpit nie.</p>
        <Link className="btn sec sm" href="/cockpit/konto">Zum Konto</Link>
        <LegalLinks />
      </div>
    </>
  );
}
