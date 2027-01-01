import Link from "next/link";
import { pageHubManager } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { businessDateString } from "@/lib/time";
import { newAutoTask } from "../../task-actions";
import { repeatLabel } from "../TaskItem";
import { AutoForm } from "./AutoForm";

// Tasks that go on everyone's list by themselves, for managers.
export default async function AutomaticTasksPage() {
  await pageHubManager();
  const autoTasks = await prisma.autoTask.findMany({ orderBy: { title: "asc" } });
  const today = businessDateString();
  return (
    <>
      <Link href="/hub/tasks" className="back-link" aria-label="Back to Tasks">
        ‹
      </Link>
      <h2 className="list-heading">
        Automatic tasks <span className="meta">({autoTasks.length})</span>
      </h2>
      <p className="meta">These go on people&apos;s lists by themselves, also for anyone added later. Changing one changes it for everyone.</p>
      {autoTasks.length === 0 ? (
        <p className="empty">No automatic tasks yet.</p>
      ) : (
        <ul className="tool-list card">
          {autoTasks.map((auto) => (
            <li key={auto.id}>
              <div className="tool-what">
                {auto.title}
                <span className="meta">
                  {[
                    auto.repeats === "weekly" ? "Weekly" : repeatLabel({ ...auto, dueOn: today }),
                    auto.needsTruck ? "People with a truck" : "Everyone",
                    auto.truckTools ? "Checks the tools in their truck" : auto.checklist.length > 0 && `${auto.checklist.length} on the checklist`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <Link href={`/hub/tasks/automatic/${auto.id}`} className="btn-text" aria-label={`Edit ${auto.title}`}>
                Edit
              </Link>
            </li>
          ))}
        </ul>
      )}
      <details className="add-panel">
        <summary className="btn btn-secondary">New Automatic Task</summary>
        <AutoForm action={newAutoTask} />
      </details>
    </>
  );
}
