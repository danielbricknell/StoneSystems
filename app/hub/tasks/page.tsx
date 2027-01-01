import Link from "next/link";
import { ListFilters } from "@/components/ListFilters";
import { activePeople, pageHub } from "@/lib/hub";
import { param, type SearchParams } from "@/lib/list-params";
import { hubPeople, lastTicked, tasksOf } from "@/lib/task-records";
import { countTasks, dueLabel, groupTasks, isRepeat } from "@/lib/tasks";
import { businessDateString } from "@/lib/time";
import { ActionButton } from "../ActionButton";
import { Figures } from "../Figures";
import { newTask, undo } from "../task-actions";
import { TaskForm } from "./TaskForm";
import { TaskItem } from "./TaskItem";

// What someone has to do, late ones first. Managers can choose anyone.
export default async function TasksPage({ searchParams }: { searchParams: SearchParams }) {
  const hub = await pageHub();
  const { userId, manages } = hub;
  const typed = param(searchParams, "repeats");
  const repeats = isRepeat(typed) ? typed : "";
  const others = manages ? (await activePeople()).filter((p) => p.id !== userId) : [];
  const person = others.find((p) => p.id === param(searchParams, "show"));
  const ownerId = person?.id ?? userId;
  const [tasks, ticked, open] = await Promise.all([tasksOf([ownerId]), lastTicked(hub), manages ? hubPeople() : []]);
  const canOpen = new Set(open.map((p) => p.id));
  const today = businessDateString();
  const groups = groupTasks(tasks.filter((task) => !repeats || task.repeats === repeats), today);
  const people = [{ value: userId, label: "Me" }, ...others.map((p) => ({ value: p.id, label: p.fullName }))];

  // A task for someone who can't open the hub would never be seen.
  const assignable = people.filter((p) => canOpen.has(p.value));

  return (
    <>
      <Figures personId={ownerId} trucks={{ type: "vehicle", assignedUserId: ownerId }} show={person?.id} counts={countTasks(tasks, today)} />
      {ticked && (
        <div className="notice notice-success task-undo" role="status">
          <span>
            Done: {ticked.title}
            {ticked.userId !== userId && ` (${others.find((p) => p.id === ticked.userId)?.fullName ?? "someone else"})`}.
            {!ticked.done && ` Next due ${dueLabel(ticked.dueOn, today)}.`}
          </span>
          <ActionButton key={ticked.lastDoneAt?.getTime()} action={undo.bind(null, ticked.id)} label="Undo" secondary />
        </div>
      )}
      <ListFilters
        action="/hub/tasks"
        filters={[
          ...(manages
            ? [{ name: "show", label: "Showing", value: person?.id ?? "", options: people.map((p) => (p.value === userId ? { ...p, value: "" } : p)) }]
            : []),
          {
            name: "repeats",
            label: "Repeats",
            value: repeats,
            options: [
              { value: "", label: "All" },
              { value: "never", label: "One-time" },
              { value: "weekly", label: "Weekly" },
              { value: "monthly", label: "Monthly" },
            ],
          },
        ]}
      />
      <div className="button-row">
        <Link href={person ? `/hub/tasks/checks?person=${person.id}` : "/hub/tasks/checks"} className="btn btn-secondary">
          Past Checks
        </Link>
        {manages && (
          <Link href="/hub/tasks/automatic" className="btn btn-secondary">
            Automatic Tasks
          </Link>
        )}
      </div>

      <details className="add-panel">
        <summary className="btn btn-secondary">New Task</summary>
        <TaskForm
          key={ownerId}
          action={newTask}
          dueOn={today}
          assign={manages ? { value: canOpen.has(ownerId) ? ownerId : userId, options: [...assignable, { value: "everyone", label: `Everyone (${assignable.length})` }] } : undefined}
        />
      </details>

      {groups.length === 0 && (
        <p className="empty">{repeats ? "No tasks match." : person ? `${person.fullName} has no tasks yet.` : "You have no tasks yet."}</p>
      )}
      {groups.map((group) => (
        <section key={group.title} className="hub-section">
          <h2 className={`list-heading${group.overdue ? " task-bad" : ""}`}>
            {group.title} <span className="meta">({group.tasks.length})</span>
          </h2>
          <ul className="tool-list card">
            {group.tasks.map((task) => (
              // A repeating one starts fresh when it moves on.
              <TaskItem key={`${task.id}:${task.dueOn}:${task.done}`} task={task} who={hub} today={today} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
