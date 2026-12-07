/** Ladezustand: ruhige Platzhalter in der Form der Seite, Text für Bildschirmleser. */
export function Skeleton({ label = "Lade deine Daten…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="skel-page" aria-busy="true">
      <p className="sr-only" role="status">{label}</p>
      <div className="skel-row">
        <div className="skel" style={{ height: 116, gridColumn: "span 2" }} />
        <div className="skel" style={{ height: 116 }} />
        <div className="skel" style={{ height: 116 }} />
      </div>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height: i === 0 ? 220 : 150, marginTop: 14 }} />)}
    </div>
  );
}
