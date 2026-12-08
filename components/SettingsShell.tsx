import type { ReactNode } from "react";
import { SettingsNav } from "./SettingsNav";

// Settings pages (and Manage Team) share Jobber's layout: a grouped menu on
// the left, the page on the right.
export function SettingsShell({ children }: { children: ReactNode }) {
  return (
    <div className="settings-layout">
      <SettingsNav />
      <div className="settings-page">{children}</div>
    </div>
  );
}
