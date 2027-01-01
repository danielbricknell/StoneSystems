import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { SettingsShell } from "@/components/SettingsShell";
import { getAccess } from "@/lib/permissions";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  if (!(await getAccess(session.userId)).admin) redirect("/");
  return (
    <main>
      <SettingsShell>{children}</SettingsShell>
    </main>
  );
}
