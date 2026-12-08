import { SettingsShell } from "@/components/SettingsShell";

// Manage Team lives under Settings (as in Jobber). Admin-only via middleware.
export default function UsersLayout({ children }: { children: React.ReactNode }) {
  return (
    <main>
      <SettingsShell>{children}</SettingsShell>
    </main>
  );
}
