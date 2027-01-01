import { redirect } from "next/navigation";
import { pageAdmin } from "@/lib/permissions";

export default async function SettingsIndex() {
  await pageAdmin();
  redirect("/settings/company");
}
