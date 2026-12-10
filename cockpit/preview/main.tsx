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
import Analytics from "@/components/pages/Analytics";
import Dashboard from "@/components/pages/Dashboard";
import DataPage from "@/components/pages/DataPage";
import DayPlanner from "@/components/pages/DayPlanner";
import GoalsPage from "@/components/pages/GoalsPage";
import NplPage from "@/components/pages/NplPage";
import ReportsPage from "@/components/pages/ReportsPage";
import SettingsPage from "@/components/pages/SettingsPage";
import PlanPage from "@/components/pages/PlanPage";
import AccountPage from "@/components/pages/AccountPage";
import AdminPage from "@/components/pages/AdminPage";
import WebsitePage from "@/components/pages/WebsitePage";

/** Dieselben Seiten wie unter src/app/cockpit, je mit Titel. */
const PAGES: Record<string, { title: string; Page: () => React.ReactNode }> = {
  "/cockpit": { title: "Dashboard", Page: Dashboard },
  "/cockpit/tag": { title: "Tagesplanung", Page: DayPlanner },
  "/cockpit/npl": { title: "Namensliste", Page: NplPage },
  "/cockpit/auswertung": { title: "Auswertung", Page: Analytics },
  "/cockpit/ziele": { title: "Ziele und Reflexion", Page: GoalsPage },
  "/cockpit/daten": { title: "Daten", Page: DataPage },
  "/cockpit/berichte": { title: "Briefing und Berichte", Page: ReportsPage },
  "/cockpit/einstellungen": { title: "Einstellungen", Page: SettingsPage },
  "/cockpit/tarif": { title: "Tarif und Abo", Page: PlanPage },
  "/cockpit/konto": { title: "Konto", Page: AccountPage },
  "/cockpit/website": { title: "Website-Statistik", Page: WebsitePage },
  "/cockpit/admin": { title: "Administration", Page: AdminPage },
};

function App() {
  const path = usePathname();
  const { title, Page } = PAGES[path] ?? PAGES["/cockpit"];
  useEffect(() => {
    document.title = `${title} · Cockpit (Vorschau)`;
  }, [title]);
  return (
    <Shell>
      <Page key={path} />
    </Shell>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
