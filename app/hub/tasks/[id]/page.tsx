import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ConfirmButton } from "@/components/ConfirmButton";
import { isId } from "@/lib/form-data";
import { activePeople, pageHub } from "@/lib/hub";
import { hubPeople, getTask, mayChange } from "@/lib/task-records";
import { dropTask, saveTask } from "../../task-actions";
import { TaskForm } from "../TaskForm";

// Change or delete one task.
export default async function TaskPage({ params }: { params: { id: string } }) {
  const hub = await pageHub();
  const task = isId(params.id) ? await getTask(params.id, hub) : null;
  if (!task) notFound();
  const back = task.userId === hub.userId ? "/hub/tasks" : `/hub/tasks?show=${task.userId}`;
  if (!mayChange(task, hub)) redirect(back);
  const canOpen = new Set(hub.manages ? (await hubPeople()).map((p) => p.id) : []);
  const people = hub.manages ? (await activePeople()).filter((p) => canOpen.has(p.id) || p.id === task.userId).map((p) => ({ value: p.id, label: p.id === hub.userId ? "Me" : p.fullName })) : [];

  return (
    <div className="narrow">
      <Link href={back} className="back-link" aria-label="Back to Tasks">
        ‹
      </Link>
      <h2>{task.title}</h2>
      <TaskForm
        action={saveTask.bind(null, task.id, task.dueOn)}
        task={{ ...task, checklist: task.items.map((item) => item.text) }}
        dueOn={task.dueOn}
        assign={people.some((p) => p.value === task.userId) ? { value: task.userId, options: people } : undefined}
      />
      <ConfirmButton action={dropTask.bind(null, task.id)} label="Delete Task" question={`Delete ${task.title}?${task.lastCheck ? " Its finished checks are kept." : ""}`} />
    </div>
  );
}
