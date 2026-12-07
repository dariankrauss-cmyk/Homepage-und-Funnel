import type { Metadata } from "next";
import AdminPage from "@/components/pages/AdminPage";

export const metadata: Metadata = { title: "Administration" };

export default function Page() {
  return <AdminPage />;
}
