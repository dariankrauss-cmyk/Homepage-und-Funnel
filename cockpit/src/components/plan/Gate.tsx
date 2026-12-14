"use client";

/**
 * Bausteine für gesperrte Funktionen und Grenzen. Komponenten fragen nur
 * hier nach, nie selbst nach dem Tarif (siehe lib/plans).
 */
import Link from "next/link";
import { useCallback, type ReactNode } from "react";
import { FEATURES, PLANS, RESOURCES, type Feature, type PlanId, type Resource } from "@/lib/plans/config";
import { getUpgradePlan, hasFeature, limitState, type LimitState } from "@/lib/plans/entitlements";
import { useAccess } from "@/lib/plans/client";
import { insightFeature } from "@/lib/plans/insights";
import { num } from "@/lib/domain/format";
import type { Allow } from "@/lib/domain/smart";

/** true/false, oder null solange die Freischaltung noch geprüft wird. */
export function useFeature(feature: Feature): boolean | null {
  const a = useAccess();
  return a ? hasFeature(a.ent, feature) : null;
}

/**
 * Filter für Erkenntnisse nach Tarif. Solange die Freischaltung geprüft wird,
 * gilt nur, was ohne Tarif sichtbar ist (nichts Bezahltes blitzt kurz auf).
 */
export function useInsightAccess(): Allow {
  const a = useAccess();
  return useCallback<Allow>((i) => (a ? hasFeature(a.ent, insightFeature(i)) : false), [a]);
}

export function useLimit(resource: Resource, usage: number): LimitState | null {
  const a = useAccess();
  return a ? limitState(a.ent, resource, usage) : null;
}

export const LOCK_ICON = (
  <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true" className="lock-ic">
    <rect x="2.6" y="6.2" width="8.8" height="6.2" rx="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M4.6 6.2V4.6a2.4 2.4 0 0 1 4.8 0v1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export function PlanBadge({ plan, lock = false }: { plan: PlanId; lock?: boolean }) {
  return (
    <span className={`plan-badge p-${plan}`}>
      {lock && LOCK_ICON}
      {PLANS[plan].name}
    </span>
  );
}

/** Ab welchem Tarif eine Funktion enthalten ist, aus der Tarif-Konfiguration gerechnet. Was FREE schon kann, braucht kein Zeichen. */
export function PlanTag({ feature }: { feature: Feature }) {
  const plan = getUpgradePlan(feature);
  return plan && plan !== "free" ? <PlanBadge plan={plan} /> : null;
}

/** Weg zur Tarifseite, mit vorgewähltem Tarif und der Funktion, um die es geht. */
export const upgradeHref = (feature: Feature | null, plan: PlanId | null) =>
  `/cockpit/tarif${plan ? `?plan=${plan}${feature ? `&f=${encodeURIComponent(feature)}` : ""}` : ""}`;

/** Eine ruhige Zeile in einer Kachel: was ein höherer Tarif hier ergänzt. Kein Pop-up. */
export function PlanHint({ feature, children }: { feature: Feature; children: ReactNode }) {
  const plan = getUpgradePlan(feature);
  if (!plan) return null;
  return (
    <Link className="plan-hint" href={upgradeHref(feature, plan)}>
      {LOCK_ICON}
      <span>{children}</span>
      <b>{PLANS[plan].name}</b>
    </Link>
  );
}

/** Zeigt den Inhalt, oder eine ruhige Erklärung mit Vorschau und Weg zum Upgrade. */
export function Locked(props: {
  feature: Feature;
  children: ReactNode;
  /** Beispielansicht mit erfundenen Daten; wird klar so beschriftet. */
  preview?: ReactNode;
  /** Kleine Form für Kacheln und Werkzeugleisten. */
  compact?: boolean;
  title?: string;
}) {
  const ok = useFeature(props.feature);
  if (ok === null) return <div className="skel" style={{ height: props.compact ? 44 : 160 }} aria-hidden="true" />;
  if (ok) return <>{props.children}</>;
  const plan = getUpgradePlan(props.feature);
  const f = FEATURES[props.feature];
  if (props.compact) {
    return (
      <div className="locked compact">
        {plan && <PlanBadge plan={plan} lock />}
        <span><b>{props.title ?? f.name}</b> {f.value}</span>
        {plan && <Link className="btn sec sm" href={upgradeHref(props.feature, plan)}>Ansehen</Link>}
      </div>
    );
  }
  return (
    <div className="locked" role="group" aria-label={`${props.title ?? f.name}: in ${plan ? PLANS[plan].name : "einem höheren Tarif"} enthalten`}>
      <div className="locked-pv" aria-hidden="true">
        {props.preview ?? <DemoChart />}
        <span className="locked-demo">Beispielansicht</span>
      </div>
      <div className="locked-tx">
        {plan && <PlanBadge plan={plan} lock />}
        <h3>{props.title ?? f.name}</h3>
        <p>{f.value}</p>
        <div className="locked-act">
          {plan && <Link className="btn" href={upgradeHref(props.feature, plan)}>Mit {PLANS[plan].name} freischalten</Link>}
          <Link className="btn sec" href="/cockpit/tarif">Tarife vergleichen</Link>
        </div>
      </div>
    </div>
  );
}

/** Bestand gegen Grenze. Über der Grenze: Daten bleiben, nur Neuanlagen ruhen. */
export function LimitMeter({ resource, usage, className }: { resource: Resource; usage: number; className?: string }) {
  const s = useLimit(resource, usage);
  if (!s || s.limit === null) return null;
  const r = RESOURCES[resource];
  const pct = Math.min(100, (usage / Math.max(1, s.limit)) * 100);
  const near = !s.over && s.left !== null && s.left <= Math.max(1, Math.ceil(s.limit * 0.1));
  return (
    <div className={`limit ${s.over ? "over" : near || !s.canCreate ? "near" : ""} ${className ?? ""}`}>
      <div className="limit-h">
        <span>{r.name}</span>
        <b>{num(usage)} von {num(s.limit)}</b>
      </div>
      <div className="bar2" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      <p className="limit-t">
        {s.over
          ? `Du hast mehr ${r.name} als dein Tarif erlaubt. Alles bleibt erhalten und nutzbar; neue ${r.name} gehen erst wieder unter ${num(s.limit)}${s.upgrade ? ` oder mit ${PLANS[s.upgrade].name}` : ""}.`
          : !s.canCreate
            ? `Grenze erreicht. Bestehende ${r.name} bleiben, für weitere brauchst du ${s.upgrade ? PLANS[s.upgrade].name : "einen höheren Tarif"}.`
            : `Noch ${num(s.left ?? 0)} frei in deinem Tarif.`}
        {s.upgrade && (s.over || !s.canCreate || near) && (
          <> <Link href={upgradeHref(null, s.upgrade)}>Tarife ansehen</Link></>
        )}
      </p>
    </div>
  );
}

/** Schlichte Beispielgrafik für gesperrte Auswertungen. */
export function DemoChart() {
  const pts = [22, 30, 26, 38, 35, 46, 42, 55, 51, 63, 60, 72];
  const path = pts.map((v, i) => `${i ? "L" : "M"}${10 + i * 26},${100 - v}`).join(" ");
  return (
    <svg viewBox="0 0 310 110" width="100%" height="110" role="presentation">
      {[30, 55, 80].map((y) => <line key={y} x1="8" x2="302" y1={y} y2={y} stroke="var(--grid)" />)}
      <path d={`${path} L296,104 L10,104 Z`} fill="var(--teal-soft)" />
      <path d={path} fill="none" stroke="var(--teal)" strokeWidth="2.4" strokeLinejoin="round" />
      {pts.map((v, i) => (i % 3 === 2 ? <rect key={i} x={4 + i * 26} y={100 - v * 0.6} width="12" height={v * 0.6} rx="3" fill="var(--gold)" opacity=".55" /> : null))}
    </svg>
  );
}
