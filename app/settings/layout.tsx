import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { SettingsTabs } from "@/components/SettingsTabs";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  if (!isAdminRole(session.roleName)) redirect("/");

  return (
    <main>
      <div className="page-header">
        <h1>Settings</h1>
      </div>
      <SettingsTabs />
      {children}
    </main>
  );
}
