/**
 * Telefonbuch-Import: vCard (iPhone, Android), CSV (Google, Outlook, Excel)
 * oder eine einfache Namensliste. Übernommen aus dem Prototyp.
 */
import { nameKey } from "./contacts";

export interface ParsedContact {
  name: string;
  reach: string;
}

function qpDecode(input: string): string {
  const s = input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) {
      bytes.push(parseInt(s.substr(i + 1, 2), 16));
      i += 3;
    } else {
      bytes.push(s.charCodeAt(i) & 255);
      i++;
    }
  }
  try {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  } catch {
    return s.replace(/=[0-9A-Fa-f]{2}/g, "");
  }
}

/** Fortsetzungszeilen zusammenführen (vCard faltet lange Zeilen). */
function unfold(text: string): string[] {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const lines: string[] = [];
  for (const ln of raw) {
    if (/^[ \t]/.test(ln) && lines.length) {
      lines[lines.length - 1] += ln.slice(1);
      continue;
    }
    lines.push(ln);
  }
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let ln = lines[i];
    if (/ENCODING=QUOTED-PRINTABLE/i.test(ln)) {
      while (/=$/.test(ln) && i + 1 < lines.length) ln = ln.slice(0, -1) + lines[++i];
    }
    out.push(ln);
  }
  return out;
}

function splitValue(v: string): string[] {
  const parts: string[] = [];
  let cur = "";
  for (let i = 0; i < v.length; i++) {
    const ch = v[i];
    if (ch === "\\" && i + 1 < v.length) {
      cur += v[i + 1];
      i++;
      continue;
    }
    if (ch === ";") {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

export function parseVcf(text: string): ParsedContact[] {
  const out: ParsedContact[] = [];
  let cur: { n?: string; fn?: string; tel?: string } | null = null;
  for (const ln of unfold(text)) {
    const up = ln.toUpperCase();
    if (up.startsWith("BEGIN:VCARD")) {
      cur = {};
      continue;
    }
    if (up.startsWith("END:VCARD")) {
      if (cur) {
        let name = "";
        if (cur.n) {
          const p = splitValue(cur.n);
          name = `${p[1] ?? ""} ${p[0] ?? ""}`.trim();
        }
        if (!name && cur.fn) {
          const f = cur.fn.trim();
          name = f.includes(",") ? `${f.split(",")[1] ?? ""} ${f.split(",")[0]}`.trim() : f;
        }
        if (name) out.push({ name, reach: (cur.tel ?? "").trim() });
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const ci = ln.indexOf(":");
    if (ci < 0) continue;
    const head = ln.slice(0, ci);
    const body = ln.slice(ci + 1);
    const key = head.split(";")[0].toUpperCase().replace(/^ITEM\d+\./, "");
    const v = /ENCODING=QUOTED-PRINTABLE/i.test(head) ? qpDecode(body) : body;
    if (key === "N" && cur.n == null) cur.n = v;
    else if (key === "FN" && cur.fn == null) cur.fn = v;
    else if (key === "TEL" && cur.tel == null) cur.tel = v;
  }
  return out;
}

function csvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  const t = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === ";" || c === "\t") {
      row.push(cur);
      cur = "";
    } else if (c === "\n") {
      row.push(cur);
      cur = "";
      rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

export function parseCsv(text: string): ParsedContact[] {
  const rows = csvRows(text);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const find = (names: string[]) => {
    for (const n of names) {
      const i = head.indexOf(n);
      if (i > -1) return i;
    }
    return -1;
  };
  const iFirst = find(["first name", "given name", "vorname", "firstname"]);
  const iLast = find(["last name", "family name", "nachname", "lastname", "surname"]);
  const iFull = find(["name", "display name", "full name", "anzeigename"]);
  const iTel = find(["phone 1 - value", "mobile", "handy", "telefon", "phone", "telefonnummer", "phone number", "kontakt"]);
  if (iFirst < 0 && iLast < 0 && iFull < 0) return [];
  const out: ParsedContact[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    let name = `${iFirst > -1 ? row[iFirst] ?? "" : ""} ${iLast > -1 ? row[iLast] ?? "" : ""}`.trim();
    if (!name && iFull > -1) name = (row[iFull] ?? "").trim();
    if (name) out.push({ name, reach: iTel > -1 ? (row[iTel] ?? "").trim() : "" });
  }
  return out;
}

/** Eine Zeile je Name. „Nachname, Vorname“ wird gedreht, Aufzählungszeichen entfernt. */
export function parseNames(text: string): ParsedContact[] {
  return text
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const l = line.replace(/^[-*•\d.)\s]+/, "").trim();
      if (!l) return null;
      if (l.includes(",")) {
        const p = l.split(",");
        return { name: `${p[1] ?? ""} ${p[0]}`.trim(), reach: "" };
      }
      return { name: l, reach: "" };
    })
    .filter((x): x is ParsedContact => x !== null);
}

/** Erkennt das Format, liest und entfernt doppelte Namen. */
export function parseContacts(text: string, fileName = ""): ParsedContact[] {
  const f = fileName.toLowerCase();
  let rows: ParsedContact[];
  if (/BEGIN:VCARD/i.test(text)) rows = parseVcf(text);
  else if (f.endsWith(".csv") || /[,;\t].*[,;\t]/.test(text.split("\n")[0] ?? "")) {
    rows = parseCsv(text);
    if (!rows.length) rows = parseNames(text);
  } else rows = parseNames(text);
  const seen = new Set<string>();
  const out: ParsedContact[] = [];
  for (const r of rows) {
    const k = nameKey(r.name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}
