import type { Metadata } from "next";
import Analytics from "@/components/pages/Analytics";

export const metadata: Metadata = { title: "Analyse" };

export default function Page() {
  return <Analytics />;
}
