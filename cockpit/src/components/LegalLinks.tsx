/** Links zu den Rechtstexten, auf jeder Seite erreichbar (siehe lib/legal.ts). */
import { LEGAL } from "@/lib/legal";

export function LegalLinks({ className }: { className?: string }) {
  if (!LEGAL.length) return null;
  return (
    <nav className={`legal${className ? ` ${className}` : ""}`} aria-label="Rechtliches">
      {LEGAL.map((l) => (
        <a key={l.id} href={l.href} target="_blank" rel="noopener noreferrer">{l.name}</a>
      ))}
    </nav>
  );
}
