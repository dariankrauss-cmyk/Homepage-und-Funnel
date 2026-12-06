import type { Metadata } from "next";
import DataPage from "@/components/pages/DataPage";

export const metadata: Metadata = { title: "Daten" };

export default function Page() {
  return <DataPage />;
}
