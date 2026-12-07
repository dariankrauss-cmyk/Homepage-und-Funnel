import type { Metadata } from "next";
import GoalsPage from "@/components/pages/GoalsPage";

export const metadata: Metadata = { title: "Ziele und Reflexion" };

export default function Page() {
  return <GoalsPage />;
}
