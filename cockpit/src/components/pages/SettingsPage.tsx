"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Card, TextField } from "@/components/ui";
import { LOCK_ICON, Locked, PlanBadge, PlanTag, upgradeHref } from "@/components/plan/Gate";
import { allowedPalettes, paletteUpgrade } from "@/lib/design/access";
import { brandSetting, readLogo, useBrand } from "@/lib/design/brand";
import { applyLook, getLook, saveLook, useEffectiveMode, useLook } from "@/lib/design/look";
import {
  DENSITIES, FONT_SCALES, PALETTES, derivePalette, seedOf,
  type CustomColors, type Look, type PaletteId,
} from "@/lib/design/themes";
import { DEV_TOOLS, testPlan, useAccess } from "@/lib/plans/client";
import { PLANS, SELLABLE, type PlanId } from "@/lib/plans/config";
import type { SubscriptionStatus } from "@/lib/plans/entitlements";
import { DashboardSettings, ProfileSettings, ExtrasSettings } from "@/components/settings/sections";
import { scrollToSection } from "@/lib/url";

const ACCENTS = ["#A8831B", "#C9A54A", "#14A090", "#1F78B4", "#3C5FC4", "#6A3FC8", "#8C1D35", "#0E7A4C", "#E06A2C", "#0A0A0A"];

function Swatch({ look, mode }: { look: Look; mode: "light" | "dark" }) {
  const vars = useMemo(() => derivePalette(seedOf(look, mode), mode), [look, mode]);
  return (
    <span className="sw" style={vars as CSSProperties} aria-hidden="true">
      <span className="sw-card">
        <span className="sw-l1" />
        <span className="sw-l2" />
        <span className="sw-bars">
          <i style={{ height: "45%", background: "var(--teal)" }} />
          <i style={{ height: "70%", background: "var(--teal)" }} />
          <i style={{ height: "100%", background: "var(--gold)" }} />
        </span>
      </span>
    </span>
  );
}

function Seg<T extends string | number>(props: { label: string; value: T; options: { v: T; name: string }[]; onChange: (v: T) => void }) {
  // Eigene Kennung statt der Beschriftung: Leerzeichen in einer id machen aria-labelledby wirkungslos.
  const id = useId();
  return (
    <div className="set-row">
      <span className="set-l" id={id}>{props.label}</span>
      <div className="seg" role="group" aria-labelledby={id}>
        {props.options.map((o) => (
          <button key={String(o.v)} type="button" aria-pressed={o.v === props.value} onClick={() => props.onChange(o.v)}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function ColorPick({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="cpick">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label={label} />
      <span>{label}<small>{value}</small></span>
    </label>
  );
}

function Appearance() {
  const look = useLook();
  const mode = useEffectiveMode();
  const access = useAccess();
  const allowed = access ? allowedPalettes(access.ent) : null;
  const [preview, setPreview] = useState<PaletteId | null>(null);

  // Vorschau einer gesperrten Farbwelt: nur angezeigt, nicht gespeichert.
  useEffect(() => {
    if (!preview) return;
    applyLook({ ...getLook(), palette: preview, accent: null });
    return () => applyLook(getLook());
  }, [preview]);

  const pick = (id: PaletteId) => {
    if (allowed && !allowed.has(id) && id !== look.palette) {
      setPreview(id);
      return;
    }
    setPreview(null);
    saveLook((cur) => ({ ...cur, palette: id }));
  };

  const customOk = allowed?.has("custom") ?? false;
  const previewPlan = preview ? paletteUpgrade(preview) : null;
  const setCustom = (c: Partial<CustomColors>) => saveLook((cur) => ({ ...cur, custom: { ...cur.custom, ...c } }));
  const all: { id: PaletteId; name: string; colors: string }[] = [
    ...PALETTES.map((p) => ({ id: p.id as PaletteId, name: p.name, colors: p.colors })),
    { id: "custom", name: "Eigene", colors: "Deine Farben" },
  ];

  return (
    <Card title="Darstellung" sub="Gilt für dieses Gerät, sofort und überall: Diagramme, Schaltflächen, Navigation und Flächen.">
      <div className="cb">
        <h3 className="set-h">Farbwelt</h3>
        <div className="pal-grid">
          {all.map((p) => {
            const locked = allowed ? !allowed.has(p.id) && p.id !== look.palette : false;
            const need = locked ? paletteUpgrade(p.id) : null;
            return (
              <button
                key={p.id} type="button" className="pal" aria-pressed={look.palette === p.id && !preview}
                data-preview={preview === p.id || undefined}
                aria-label={`Farbwelt ${p.name}${locked ? `, Vorschau${need ? `, enthalten in ${PLANS[need].name}` : ""}` : ""}`}
                onClick={() => pick(p.id)}
              >
                <Swatch look={{ ...look, palette: p.id, accent: p.id === look.palette ? look.accent : null }} mode={mode} />
                <span className="pal-n">
                  <b>{p.name}</b>
                  {need ? <PlanBadge plan={need} lock /> : <small>{p.colors}</small>}
                </span>
              </button>
            );
          })}
        </div>
        {preview && (
          <div className="notice pv-note" role="status">
            <span>
              <b>Vorschau: {all.find((p) => p.id === preview)?.name}.</b> So sieht dein Cockpit damit aus.
              {previewPlan && ` Gespeichert wird sie mit ${PLANS[previewPlan].name}.`}
            </span>
            <span className="pv-act">
              <button type="button" className="btn sec sm" onClick={() => setPreview(null)}>Vorschau beenden</button>
              <Link className="btn sm" href={upgradeHref(preview === "custom" ? "themes.custom" : null, previewPlan)}>Tarife ansehen</Link>
            </span>
          </div>
        )}

        {look.palette === "custom" && customOk && (
          <div className="set-box">
            <h3 className="set-h">Eigene Farbwelt</h3>
            <div className="cpicks">
              <ColorPick label="Ergebnis (Akzent)" value={look.custom.accent} onChange={(v) => setCustom({ accent: v })} />
              <ColorPick label="Aktivität (Zweitfarbe)" value={look.custom.accent2} onChange={(v) => setCustom({ accent2: v })} />
            </div>
            <Seg
              label="Grundton" value={look.custom.tone}
              options={[{ v: "neutral", name: "Neutral" }, { v: "warm", name: "Warm" }, { v: "cool", name: "Kühl" }]}
              onChange={(tone) => setCustom({ tone })}
            />
            <p className="tiny muted">Zu helle oder zu dunkle Farben werden automatisch angepasst, damit alles lesbar bleibt.</p>
          </div>
        )}

        <Seg
          label="Modus" value={look.mode}
          options={[{ v: "light", name: "Hell" }, { v: "dark", name: "Dunkel" }, { v: "system", name: "Wie Gerät" }]}
          onChange={(m) => saveLook((cur) => ({ ...cur, mode: m }))}
        />

        <div className="set-row">
          <span className="set-l">Akzentfarbe</span>
          <Locked feature="themes.custom" compact title="Eigene Akzentfarbe">
            <div className="acc-row">
              <button type="button" className="acc auto" aria-pressed={!look.accent} onClick={() => saveLook((c) => ({ ...c, accent: null }))}>
                Wie Farbwelt
              </button>
              {ACCENTS.map((c) => (
                <button
                  key={c} type="button" className="acc" aria-pressed={look.accent === c} aria-label={`Akzent ${c}`}
                  style={{ background: c }} onClick={() => saveLook((cur) => ({ ...cur, accent: c }))}
                />
              ))}
              <ColorPick label="Eigene" value={look.accent ?? ACCENTS[0]} onChange={(v) => saveLook((cur) => ({ ...cur, accent: v }))} />
            </div>
          </Locked>
        </div>

        <Seg
          label="Schriftgröße" value={look.scale}
          options={FONT_SCALES.map((f) => ({ v: f.v, name: f.name }))}
          onChange={(scale) => saveLook((cur) => ({ ...cur, scale }))}
        />
        <Seg
          label="Dichte" value={look.density}
          options={DENSITIES.map((d) => ({ v: d.id, name: d.name }))}
          onChange={(density) => saveLook((cur) => ({ ...cur, density }))}
        />

        <div className="look-pv" aria-label="Vorschau der Darstellung" role="group">
          <div className="kpi">
            <div className="lb"><span className="ad out" aria-hidden="true" />Beispiel: Monat</div>
            <div className="vl">86<small> %</small></div>
            <div className="sb"><span className="trend up">▲ 12 %</span> zum Vormonat</div>
            <div className="bar2" aria-hidden="true"><i className="gold" style={{ width: "86%" }} /></div>
          </div>
          <div className="look-pv-b">
            <span className="pill t">Aktivität</span>
            <span className="pill au">Ergebnis</span>
            <span className="pill g">Erreicht</span>
            <button type="button" className="btn sm" tabIndex={-1} aria-hidden="true">Primär</button>
            <button type="button" className="btn sec sm" tabIndex={-1} aria-hidden="true">Zweitrangig</button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Branding() {
  const brand = useBrand();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card title="Eigenes Branding" sub="Firmenname und Logo erscheinen in der Navigation und in Berichten." extra={<PlanTag feature="branding.custom" />}>
      <div className="cb">
        <Locked
          feature="branding.custom"
          preview={<div className="brand-demo"><span className="brand-mk">MV</span><b>Muster Vermögensberatung</b></div>}
        >
          <div className="fgrid" style={{ padding: 0 }}>
            <TextField label="Firmenname" value={brand.name} maxLength={40} placeholder="z. B. Muster Finanzberatung" onCommit={(name) => brandSetting.set((b) => ({ ...b, name }))} />
            <div>
              <span className="fl">Logo</span>
              <div className="logo-pick">
                {brand.logo
                  ? <img src={brand.logo} alt="Dein Logo" width={44} height={44} />
                  : <span className="logo-ph" aria-hidden="true">{brand.name.slice(0, 2).toUpperCase() || "–"}</span>}
                <label className="btn sec sm">
                  {brand.logo ? "Anderes Logo" : "Logo wählen"}
                  <input
                    type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      try {
                        const logo = await readLogo(f);
                        brandSetting.set((b) => ({ ...b, logo }));
                        setMsg("Logo übernommen.");
                      } catch (err) {
                        setMsg((err as Error).message);
                      }
                    }}
                  />
                </label>
                {brand.logo && (
                  <button type="button" className="btn sec sm" onClick={() => { brandSetting.set((b) => ({ ...b, logo: null })); setMsg("Logo entfernt."); }}>
                    Entfernen
                  </button>
                )}
              </div>
              <p className="tiny muted" role="status">{msg ?? "PNG, JPEG, WebP oder SVG bis etwa 290 KB. Am besten quadratisch."}</p>
            </div>
          </div>
        </Locked>
      </div>
    </Card>
  );
}

const STATUS_NAMES: { v: SubscriptionStatus; name: string }[] = [
  { v: "active", name: "Aktiv" },
  { v: "trialing", name: "Probezeit" },
  { v: "past_due", name: "Zahlung offen" },
  { v: "canceled", name: "Gekündigt" },
  { v: "unpaid", name: "Unbezahlt" },
];

/**
 * Abo-Status beim Wechsel des simulierten Tarifs: FREE hat kein Abo, ein
 * bezahlter Tarif ohne Abo wäre wieder FREE. Ein gewählter Sonderfall (etwa
 * „Zahlung offen“) bleibt beim Wechsel zwischen bezahlten Tarifen erhalten.
 */
function simStatus(plan: PlanId, cur: SubscriptionStatus | undefined): SubscriptionStatus {
  if (plan === "free") return "none";
  return cur && cur !== "none" ? cur : "active";
}

function TestMode() {
  const t = testPlan?.use() ?? null;
  if (!testPlan) return null;
  const set = testPlan.set;
  return (
    <Card title="Testmodus" sub="Nur in Entwicklung, Vorschau und Testbuild. Im veröffentlichten Cockpit gibt es diesen Bereich nicht." className="devtools">
      <div className="cb">
        <Seg<string>
          label="Tarif simulieren" value={t?.plan ?? "off"}
          options={[{ v: "off", name: "Aus" }, ...SELLABLE.map((p) => ({ v: p, name: PLANS[p].name }))]}
          onChange={(v) => set(v === "off" ? null : { plan: v as PlanId, status: simStatus(v as PlanId, t?.status) })}
        />
        {t && (
          <div className="set-row">
            <label className="set-l" htmlFor="dev-status">Abo-Status</label>
            <select id="dev-status" value={t.status} style={{ width: "auto" }} onChange={(e) => set({ ...t, status: e.target.value as SubscriptionStatus })}>
              {STATUS_NAMES.map((s) => <option key={s.v} value={s.v}>{s.name}</option>)}
            </select>
          </div>
        )}
        <p className="tiny muted">Simuliert nur, was du siehst. Es wird nichts bezahlt, kein Konto angelegt und nichts auf einem Server freigeschaltet.</p>
      </div>
    </Card>
  );
}

const SECTIONS = [
  { id: "darstellung", name: "Darstellung" },
  { id: "dashboard", name: "Dashboard" },
  { id: "profil", name: "Profil und Vorlage" },
  { id: "branding", name: "Branding" },
  { id: "extras", name: "Erfolge und Tastatur" },
  { id: "testmodus", name: "Testmodus" },
];

function Section({ id, children }: { id: string; children: ReactNode }) {
  return <div id={id} className="set-sec">{children}</div>;
}

export default function SettingsPage() {
  return (
    <>
      <nav className="set-nav" aria-label="Abschnitte">
        {SECTIONS.filter((x) => x.id !== "testmodus" || DEV_TOOLS).map((x) => (
          <a key={x.id} href={`#${x.id}`} onClick={(e) => { e.preventDefault(); scrollToSection(x.id); }}>{x.name}</a>
        ))}
      </nav>
      <Section id="darstellung"><Appearance /></Section>
      <Section id="dashboard"><DashboardSettings /></Section>
      <Section id="profil"><ProfileSettings /></Section>
      <Section id="branding"><Branding /></Section>
      <Section id="extras"><ExtrasSettings /></Section>
      {DEV_TOOLS && <Section id="testmodus"><TestMode /></Section>}
      <p className="tiny muted set-foot">
        {LOCK_ICON} Gesperrte Bereiche zeigen, was dein Tarif noch nicht enthält. Deine Daten bleiben bei jedem Tarifwechsel erhalten.
      </p>
    </>
  );
}
