"use client";

/** In der Vorschau auf claude.ai sind Downloads gesperrt; dort wird in die Zwischenablage kopiert. */
export const PREVIEW = process.env.NEXT_PUBLIC_COCKPIT_PREVIEW === "1";

/** Speichert Text als Datei. In der Vorschau: kopiert ihn und gibt "copied" zurück. */
export async function saveText(name: string, text: string, mime: string): Promise<"saved" | "copied" | "failed"> {
  if (PREVIEW) {
    try {
      await navigator.clipboard.writeText(text);
      return "copied";
    } catch {
      return "failed";
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return "saved";
}
