"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Card, Modal } from "@/components/ui";
import { ACCOUNTS_ENABLED } from "@/lib/account/config";
import { deleteAccount, refreshMe, serverExport, type Me } from "@/lib/account/api";
import {
  AuthError, requestReset, resendConfirmation, session, signIn, signOut, signUp, takeSessionFromUrl, updatePassword, updateProfile, useSession,
} from "@/lib/account/session";
import { todayStr } from "@/lib/domain/dates";
import { saveText } from "@/lib/download";
import { PLANS } from "@/lib/plans/config";
import { useAccess } from "@/lib/plans/client";
import { exportBackup, wipeDevice } from "@/lib/store/local";
import { PlanBadge } from "../plan/Gate";
import { ProfileSection } from "../account/ProfileSection";
import { useQueryParam } from "@/lib/url";
import { legalHref } from "@/lib/legal";

type Msg = { kind: "ok" | "bad"; text: string } | null;

function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p className={`form-msg ${msg.kind}`} role={msg.kind === "bad" ? "alert" : "status"}>{msg.text}</p>;
}

/** Datenexport und Löschen auf diesem Gerät: geht immer, auch ohne Konto. */
function DeviceData() {
  const [msg, setMsg] = useState<Msg>(null);
  const [confirm, setConfirm] = useState(false);
  const [word, setWord] = useState("");
  return (
    <Card title="Deine Daten auf diesem Gerät" sub="Export und Löschung nach DSGVO, ohne Umweg über uns.">
      <div className="cb">
        <div className="qact">
          <button
            type="button" className="btn sec"
            onClick={async () => {
              const r = await saveText(`cockpit-export-${todayStr()}.json`, exportBackup(), "application/json");
              setMsg(r === "failed" ? { kind: "bad", text: "Export nicht möglich." } : { kind: "ok", text: r === "copied" ? "In der Vorschau kopiert statt gespeichert." : "Export gespeichert: alle Einträge, Kontakte, Ziele, Reflexionen, dein Profil und Einstellungen." });
            }}
          >
            Alle Daten exportieren (JSON)
          </button>
          <Link className="btn sec" href="/cockpit/berichte">Auswertungen als CSV</Link>
          <button type="button" className="btn sec crit" onClick={() => setConfirm(true)}>Alles auf diesem Gerät löschen</button>
        </div>
        <Note msg={msg} />
      </div>
      {confirm && (
        <Modal title="Alles auf diesem Gerät löschen?" onClose={() => { setConfirm(false); setWord(""); }} size="narrow">
          <div className="cb">
            <p style={{ marginTop: 0 }}>Gelöscht werden alle Einträge, Kontakte, Ziele, Reflexionen, dein Profil und Einstellungen in diesem Browser. Das lässt sich nicht rückgängig machen. Exportiere vorher, wenn du etwas behalten willst.</p>
            <label className="fl">
              Zum Bestätigen LÖSCHEN eintippen
              <input type="text" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
            </label>
            <div className="dlg-f" style={{ padding: "12px 0 0" }}>
              <button type="button" className="btn danger" disabled={word.trim() !== "LÖSCHEN"} onClick={() => {
                wipeDevice();
                // Bewusst neu laden: Erst so sind auch alle zwischengespeicherten Daten im Speicher der Seite weg.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                window.location.assign("/cockpit");
              }}>
                Endgültig löschen
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function AuthForms({ next }: { next: string | null }) {
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "in") {
        await signIn(email.trim(), pw);
        await refreshMe().catch(() => undefined);
        if (next?.startsWith("/cockpit")) window.location.assign(next);
      } else if (mode === "up") {
        if (pw.length < 10) throw new AuthError("Nimm mindestens 10 Zeichen für das Passwort.");
        const r = await signUp(email.trim(), pw);
        setMsg({ kind: "ok", text: r.needsConfirmation ? "Fast geschafft: Wir haben dir eine E-Mail geschickt. Bestätige deine Adresse über den Link darin." : "Konto angelegt. Du bist angemeldet." });
      } else {
        await requestReset(email.trim());
        setMsg({ kind: "ok", text: "Wenn es ein Konto mit dieser Adresse gibt, ist eine E-Mail mit einem Link zum Zurücksetzen unterwegs." });
      }
    } catch (err) {
      setMsg({ kind: "bad", text: err instanceof AuthError ? err.message : "Das hat nicht geklappt." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={mode === "in" ? "Anmelden" : mode === "up" ? "Konto anlegen" : "Passwort vergessen"}>
      <form className="cb auth" onSubmit={submit}>
        <div className="seg" role="group" aria-label="Was möchtest du tun?">
          <button type="button" aria-pressed={mode === "in"} onClick={() => setMode("in")}>Anmelden</button>
          <button type="button" aria-pressed={mode === "up"} onClick={() => setMode("up")}>Registrieren</button>
          <button type="button" aria-pressed={mode === "reset"} onClick={() => setMode("reset")}>Passwort vergessen</button>
        </div>
        <label className="fl">E-Mail<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== "reset" && (
          <label className="fl">
            Passwort
            <input type="password" required minLength={mode === "up" ? 10 : 1} autoComplete={mode === "up" ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
        )}
        <button type="submit" className="btn" disabled={busy}>{mode === "in" ? "Anmelden" : mode === "up" ? "Konto anlegen" : "Link schicken"}</button>
        {mode === "up" && (
          <p className="tiny muted">
            Mit dem Anlegen akzeptierst du die <Ext href={legalHref("agb")}>Nutzungsbedingungen</Ext>. Wie wir deine Daten
            verarbeiten, steht in der <Ext href={legalHref("datenschutz")}>Datenschutzerklärung</Ext>.
          </p>
        )}
        <Note msg={msg} />
      </form>
    </Card>
  );
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  return (
    <Card title="Neues Passwort festlegen">
      <form
        className="cb auth"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            if (pw.length < 10) throw new AuthError("Nimm mindestens 10 Zeichen.");
            await updatePassword(pw);
            setMsg({ kind: "ok", text: "Passwort geändert." });
            onDone();
          } catch (err) {
            setMsg({ kind: "bad", text: (err as Error).message });
          }
        }}
      >
        <label className="fl">Neues Passwort<input type="password" required minLength={10} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button type="submit" className="btn">Speichern</button>
        <Note msg={msg} />
      </form>
    </Card>
  );
}

function SignedIn() {
  const sess = useSession()!;
  const access = useAccess();
  const [me, setMe] = useState<Me | null>(null);
  const [name, setName] = useState(sess.user.name ?? "");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [del, setDel] = useState(false);
  const [word, setWord] = useState("");
  const [wipeToo, setWipeToo] = useState(true);
  useEffect(() => {
    refreshMe().then(setMe).catch(() => undefined);
  }, []);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: "ok", text: ok });
    } catch (e) {
      setMsg({ kind: "bad", text: (e as Error).message });
    }
  };
  return (
    <>
      <Card title="Anmeldung" sub={sess.user.email}>
        <div className="cb auth">
          {!sess.user.confirmed && (
            <p className="form-msg bad">
              Deine E-Mail-Adresse ist noch nicht bestätigt.{" "}
              <button type="button" className="linkbtn" onClick={() => run(() => resendConfirmation(sess.user.email), "Bestätigungsmail erneut geschickt.")}>Erneut schicken</button>
            </p>
          )}
          <label className="fl">Name<input type="text" value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} /></label>
          <button type="button" className="btn sec" onClick={() => run(() => updateProfile(name.trim()), "Profil gespeichert.")}>Name speichern</button>
          <label className="fl">Neues Passwort<input type="password" value={pw} minLength={10} autoComplete="new-password" onChange={(e) => setPw(e.target.value)} /></label>
          <button type="button" className="btn sec" disabled={pw.length < 10} onClick={() => run(async () => { await updatePassword(pw); setPw(""); }, "Passwort geändert.")}>Passwort ändern</button>
          <Note msg={msg} />
        </div>
      </Card>
      <Card title="Abo" className="mt">
        <div className="cb">
          <p style={{ marginTop: 0 }}>
            {access && <PlanBadge plan={access.ent.plan} />} {me ? `Status: ${me.status === "none" ? "kein Abo" : me.status}` : "Wird geladen…"}
          </p>
          <Link className="btn sec" href="/cockpit/tarif">Tarif, Rechnungen und Kündigung</Link>
        </div>
      </Card>
      <Card title="Konto" className="mt">
        <div className="cb qact">
          <button type="button" className="btn sec" onClick={async () => {
            const data = await serverExport().catch((e: Error) => ({ error: e.message }));
            const r = await saveText(`cockpit-konto-${todayStr()}.json`, JSON.stringify(data, null, 1), "application/json");
            setMsg({ kind: r === "failed" ? "bad" : "ok", text: r === "copied" ? "In der Vorschau kopiert." : "Kontodaten vom Server exportiert." });
          }}>Kontodaten vom Server exportieren</button>
          <button type="button" className="btn sec" onClick={() => void signOut()}>Abmelden</button>
          <button type="button" className="btn sec crit" onClick={() => setDel(true)}>Konto löschen</button>
        </div>
      </Card>
      {del && (
        <Modal title="Konto endgültig löschen?" onClose={() => setDel(false)} size="narrow">
          <div className="cb">
            <p style={{ marginTop: 0 }}>
              Das Konto, dein Abo{access && access.ent.paidPlan !== "free" ? ` (${PLANS[access.ent.paidPlan].name}, wird sofort gekündigt)` : ""} und alles, was auf dem Server liegt, werden gelöscht.
              Rechnungen bewahren wir nur so lange auf, wie das Gesetz es verlangt.
            </p>
            <label className="ck"><input type="checkbox" checked={wipeToo} onChange={(e) => setWipeToo(e.target.checked)} />Auch die Daten auf diesem Gerät löschen</label>
            <label className="fl">Zum Bestätigen LÖSCHEN eintippen<input type="text" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" /></label>
            <div className="dlg-f" style={{ padding: "12px 0 0" }}>
              <button
                type="button" className="btn danger" disabled={word.trim() !== "LÖSCHEN"}
                onClick={() => run(async () => {
                  await deleteAccount("LÖSCHEN");
                  await signOut();
                  if (wipeToo) wipeDevice();
                  // Bewusst neu laden, damit nichts vom gelöschten Konto im Speicher der Seite bleibt.
                  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                  window.location.assign("/cockpit");
                }, "Konto gelöscht.")}
              >
                Endgültig löschen
              </button>
            </div>
            <Note msg={msg} />
          </div>
        </Modal>
      )}
    </>
  );
}

/** Link zu einem Rechtstext, oder nur der Text, solange die Adresse fehlt. */
function Ext({ href, children }: { href: string | null; children: string }) {
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>;
}

export default function AccountPage() {
  const sess = useSession();
  const next = useQueryParam("next");
  useEffect(() => {
    if (!ACCOUNTS_ENABLED) return;
    takeSessionFromUrl();
  }, []);

  if (!ACCOUNTS_ENABLED) {
    return (
      <>
        <ProfileSection />
        <div className="notice mt" role="note">
          <span aria-hidden="true">i</span>
          <span>
            <b>Konten sind in dieser Fassung noch nicht freigeschaltet.</b> Anmeldung, Geräteabgleich und Abo starten gemeinsam.
            Bis dahin liegen deine Daten nur in diesem Browser, und alle Funktionen sind frei. Nichts wird abgebucht.
          </span>
        </div>
        <DeviceData />
      </>
    );
  }
  // Angemeldet steht das eigene Profil oben; wer sich erst anmelden will, sieht zuerst das Formular.
  const signedIn = !!sess && !sess.recovery;
  return (
    <>
      {signedIn && <ProfileSection />}
      <div className={`acct${signedIn ? " mt" : ""}`}>
        {sess?.recovery ? <NewPassword onDone={() => session.set((x) => (x ? { ...x, recovery: false } : x))} /> : sess ? <SignedIn /> : <AuthForms next={next} />}
      </div>
      {!signedIn && <div className="mt"><ProfileSection /></div>}
      <div className="acct mt"><DeviceData /></div>
    </>
  );
}
