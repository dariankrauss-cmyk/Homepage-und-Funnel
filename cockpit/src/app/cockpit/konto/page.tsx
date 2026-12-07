import type { Metadata } from "next";
import AccountPage from "@/components/pages/AccountPage";

export const metadata: Metadata = { title: "Konto" };

export default function Page() {
  return <AccountPage />;
}
