// Prüft den fertigen Build in out/: Ohne NEXT_PUBLIC_DEV_TOOLS=1 darf nichts
// vom Testmodus enthalten sein. Läuft nach jedem "npm run build", also auch
// bei Cloudflare vor dem Veröffentlichen. Schlägt fehl, statt still
// weiterzumachen.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const OUT = new URL("../out/", import.meta.url).pathname;
const MARKERS = ["cockpit-devplan", "Testmodus: Tarif"];

if (process.env.NEXT_PUBLIC_DEV_TOOLS === "1") {
  console.log("check-build: Testbuild mit Testmodus (NEXT_PUBLIC_DEV_TOOLS=1), nicht veröffentlichen.");
  process.exit(0);
}

const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|html|txt|json)$/.test(name)) {
      const text = readFileSync(p, "utf8");
      for (const m of MARKERS) if (text.includes(m)) hits.push(`${p.slice(OUT.length)}: ${m}`);
    }
  }
};
walk(OUT);
if (hits.length) {
  console.error("check-build: Der Testmodus steckt im Produktions-Build:\n" + hits.join("\n"));
  process.exit(1);
}
console.log("check-build: Produktions-Build ohne Testmodus.");
