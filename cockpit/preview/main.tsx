/**
 * Vorschau der App als eine einzige HTML-Seite für claude.ai. Dieselben
 * Komponenten wie in Next.js; nur Link und Navigation sind ersetzt (siehe shims).
 */
import "./fonts.css";
import "../src/app/globals.css";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { usePathname } from "next/navigation";
import Shell from "@/components/Shell";
import Dashboard from "@/components/pages/Dashboard";
import DayPlanner from "@/components/pages/DayPlanner";
import DataPage from "@/components/pages/DataPage";

const TITLES: Record<string, string> = { "/cockpit": "Dashboard", "/cockpit/tag": "Tagesplanung", "/cockpit/daten": "Daten" };

function App() {
  const path = usePathname();
  useEffect(() => {
    document.title = `${TITLES[path] ?? "Dashboard"} · Cockpit (Vorschau)`;
  }, [path]);
  return (
    <Shell>
      {path === "/cockpit/tag" ? <DayPlanner /> : path === "/cockpit/daten" ? <DataPage /> : <Dashboard />}
    </Shell>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
