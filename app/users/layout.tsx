import { SettingsShell } from "@/components/SettingsShell";

// Manage Team lives under Settings (as in Jobber). Each page checks it's an administrator.
export default function UsersLayout({ children }: { children: React.ReactNode }) {
  return (
    <main>
      <SettingsShell>{children}</SettingsShell>
    </main>
  );
}
