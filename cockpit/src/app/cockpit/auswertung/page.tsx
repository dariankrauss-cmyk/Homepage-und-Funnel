import type { Metadata } from "next";
import Analytics from "@/components/pages/Analytics";

export const metadata: Metadata = { title: "Auswertung" };

export default function Page() {
  return <Analytics />;
}
