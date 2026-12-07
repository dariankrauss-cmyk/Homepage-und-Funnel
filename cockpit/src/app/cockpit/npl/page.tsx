import type { Metadata } from "next";
import NplPage from "@/components/pages/NplPage";

export const metadata: Metadata = { title: "Namensliste" };

export default function Page() {
  return <NplPage />;
}
