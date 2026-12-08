"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ACCOUNTS_ENABLED } from "@/lib/account/config";
import { status, type Status } from "@/lib/account/api";
import { useAccess } from "@/lib/plans/client";
import { TestBanner } from "./plan/TestTools";

/** Hinweise über allen Seiten: Wartung, Zahlungsproblem, Testmodus. Ruhig, nie blockierend. */
export function StatusBanner() {
  const access = useAccess();
  const [st, setSt] = useState<Status | null>(null);
  useEffect(() => {
    if (!ACCOUNTS_ENABLED) return;
    let live = true;
    void status().then((s) => live && setSt(s));
    return () => {
      live = false;
    };
  }, []);
  const out = [];
  if (st?.maintenance) {
    out.push(<div key="m" className="banner warn" role="status"><b>Wartung:</b> {st.message ?? "Käufe sind kurz pausiert. Alles auf diesem Gerät funktioniert weiter."}</div>);
  }
  if (access?.ent.graceUntil) {
    out.push(
      <div key="g" className="banner crit" role="status">
        <b>Zahlung fehlgeschlagen.</b> Dein Zugang läuft bis {new Date(access.ent.graceUntil).toLocaleDateString("de-DE")} weiter.
        {" "}<Link href="/cockpit/tarif">Zahlungsmethode aktualisieren</Link>
      </div>,
    );
  }
  if (access?.source === "test" && TestBanner) out.push(<TestBanner key="t" plan={access.ent.plan} />);
  return out.length ? <div className="banners">{out}</div> : null;
}
