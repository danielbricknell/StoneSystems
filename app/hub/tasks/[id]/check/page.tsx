import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isId } from "@/lib/form-data";
import { pageHub } from "@/lib/hub";
import { getTask } from "@/lib/task-records";
import { whenDue } from "@/lib/tasks";
import { businessDateString } from "@/lib/time";
import { finishCheck, saveCheck } from "../../../task-actions";
import { CheckForm } from "./CheckForm";

// A task's checklist, to tick as you go.
export default async function CheckPage({ params }: { params: { id: string } }) {
  const hub = await pageHub();
  const task = isId(params.id) ? await getTask(params.id, hub) : null;
  if (!task) notFound();
  const back = task.userId === hub.userId ? "/hub/tasks" : `/hub/tasks?show=${task.userId}`;
  if (task.done || task.items.length === 0) redirect(back);

  return (
    <div className="narrow">
      <Link href={back} className="back-link" aria-label="Back to Tasks">
        ‹
      </Link>
      <h2>{task.title}</h2>
      <p className="meta">{whenDue(task.dueOn, businessDateString())}</p>
      {task.instructions && <p className="need-text">{task.instructions}</p>}
      <CheckForm
        save={saveCheck.bind(null, task.id, task.dueOn)}
        finish={finishCheck.bind(null, task.id, task.dueOn)}
        items={task.items}
        ticked={task.ticked}
        problems={task.problems}
      />
    </div>
  );
}
