import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Seite nicht gefunden" };

/** Für Adressen, die es nicht gibt. Cloudflare liefert sie als 404.html aus. */
export default function NotFound() {
  return (
    <main className="nf">
      <div className="card nf-card">
        <p className="nf-code" aria-hidden="true">404</p>
        <h1>Diese Seite gibt es nicht</h1>
        <p className="muted">Vielleicht ist die Adresse vertippt oder der Link veraltet.</p>
        <Link className="btn" href="/cockpit">Zum Cockpit</Link>
      </div>
    </main>
  );
}
