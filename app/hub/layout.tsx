import type { ReactNode } from "react";
import { pageHub } from "@/lib/hub";
import { HubTabs } from "./HubTabs";

// The Employee Hub: what each person has and needs for work. Not in Jobber.
// Every page checks who may see it too, since a layout isn't run again when
// moving between its pages.
export default async function HubLayout({ children }: { children: ReactNode }) {
  await pageHub();
  return (
    <main>
      <div className="page-header">
        <h1>Employee Hub</h1>
      </div>
      <HubTabs />
      {children}
    </main>
  );
}
