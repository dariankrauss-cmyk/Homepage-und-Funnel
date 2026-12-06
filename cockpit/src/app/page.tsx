import { redirect } from "next/navigation";

/** Die Homepage entsteht in M5. Bis dahin führt die Startadresse ins Cockpit. */
export default function Home() {
  redirect("/cockpit");
}
