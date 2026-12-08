import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { SettingsShell } from "@/components/SettingsShell";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  if (!isAdminRole(session.roleName)) redirect("/");
  return (
    <main>
      <SettingsShell>{children}</SettingsShell>
    </main>
  );
}
