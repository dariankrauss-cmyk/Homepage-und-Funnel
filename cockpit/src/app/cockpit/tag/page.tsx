import type { Metadata } from "next";
import DayPlanner from "@/components/pages/DayPlanner";

export const metadata: Metadata = { title: "Tagesplanung" };

export default function Page() {
  return <DayPlanner />;
}
