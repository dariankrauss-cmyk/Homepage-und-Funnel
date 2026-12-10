// Baut die Vorschau und setzt sie zu einer einzigen HTML-Datei zusammen:
// preview/dist/index.html. Aufruf: npm run preview:build
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";

const here = import.meta.dirname;
const dist = path.join(here, "dist");
await build({ configFile: path.join(here, "vite.config.mts") });

const js = fs.readFileSync(path.join(dist, "app.js"), "utf8").replace(/<\/script/gi, "<\\/script");
// Im Browser gibt es kein process: Jede Variable, die der Code liest, braucht
// in vite.config.mts einen Wert, sonst bleibt die Vorschau weiß.
const missing = [...new Set(js.match(/process\.env\.\w+/g) ?? [])];
if (missing.length) throw new Error(`Vorschau: ohne Wert in vite.config.mts (define): ${missing.join(", ")}`);
const css = fs.readFileSync(path.join(dist, "app.css"), "utf8").replace(/<\/style/gi, "<\\/style");
// Dasselbe Kopfzeilen-Skript wie in der App: Farbwelt vor dem ersten Zeichnen.
const { LOOK_SCRIPT: theme } = await import("../src/lib/design/look-script.ts");
const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cockpit (Vorschau)</title>
<style>${css}</style>
<script>${theme}</script>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`;
fs.writeFileSync(path.join(dist, "index.html"), html);
for (const f of ["app.js", "app.css"]) fs.rmSync(path.join(dist, f), { force: true });
console.log(`Vorschau: ${path.join(dist, "index.html")} (${Math.round(html.length / 1024)} KB)`);
