import type { ReactNode } from "react";
import { pageHub } from "@/lib/hub";
import { countNewNeeds, unseenNeeds } from "@/lib/need-records";
import { HubTabs } from "./HubTabs";
import { NewNeeds } from "./NewNeeds";

// The Employee Hub: what each person has and needs for work. Not in Jobber.
// Every page checks who may see it too, since a layout isn't run again when
// moving between its pages.
export default async function HubLayout({ children }: { children: ReactNode }) {
  const { userId, manages } = await pageHub();
  const [newNeeds, unseen] = manages ? await Promise.all([countNewNeeds(), unseenNeeds(userId)]) : [0, []];
  return (
    <main>
      <div className="page-header">
        <h1>Employee Hub</h1>
      </div>
      {unseen.length > 0 && <NewNeeds needs={unseen} />}
      <HubTabs manages={manages} newNeeds={newNeeds} />
      {children}
    </main>
  );
}
