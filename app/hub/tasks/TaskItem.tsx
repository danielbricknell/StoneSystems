import type { TaskCheck } from "@prisma/client";
import Link from "next/link";
import { describeRepeat } from "@/lib/recurrence";
import { mayChange, type TaskView } from "@/lib/task-records";
import { whenDue, type Repeat } from "@/lib/tasks";
import { formatShortDate } from "@/lib/time";
import { tick, untick } from "../task-actions";
import { TickButton } from "./TickButton";

/** "Weekly on Friday", "Monthly on the 31st" */
export function repeatLabel({ repeats, dueOn, day }: { repeats: Repeat; dueOn: string; day: number }): string {
  if (repeats === "never") return "";
  // January has every day a monthly one can be on.
  const start = repeats === "weekly" ? dueOn : `2027-01-${String(day).padStart(2, "0")}`;
  return describeRepeat({ start, repeat: { every: 1, unit: repeats === "weekly" ? "week" : "month", weekdays: [] } });
}

/** "4 of 5 checked. Missed: Oil. Problems: low tire" */
export function CheckResult({ check }: { check: Pick<TaskCheck, "total" | "missed" | "problems"> }) {
  const bad = check.missed.length > 0 || !!check.problems;
  return (
    <span className={bad ? "task-bad" : undefined}>
      {check.total > 0 && `${check.total - check.missed.length} of ${check.total} checked`}
      {check.missed.length > 0 && (
        <>
          {check.total > 0 && ". "}
          <strong>Missed:</strong> {check.missed.join(", ")}
        </>
      )}
      {check.problems && (
        <>
          {(check.total > 0 || check.missed.length > 0) && ". "}
          <strong>Problems:</strong> {check.problems}
        </>
      )}
    </span>
  );
}

export function TaskItem({ task, who, today }: { task: TaskView; who: { userId: string; manages: boolean }; today: string }) {
  const overdue = !task.done && task.dueOn < today;
  const checklist = task.items.length > 0 ? `/hub/tasks/${task.id}/check` : undefined;
  const setBy = task.auto ? "Automatic" : task.setBy.id !== task.userId && `Set by ${task.setBy.id === who.userId ? "you" : task.setBy.fullName}`;
  return (
    <li className={overdue ? "is-low" : undefined}>
      <TickButton action={task.done ? untick.bind(null, task.id) : tick.bind(null, task.id, task.dueOn)} title={task.title} done={task.done} checklist={checklist} />
      <div className="tool-what">
        <span className={task.done ? "task-done" : undefined}>{task.title}</span>
        <span className="meta">
          {task.done ? (
            task.lastDoneAt && `Done ${formatShortDate(task.lastDoneAt)}`
          ) : (
            <span className={overdue ? "task-bad" : undefined}>{whenDue(task.dueOn, today)}</span>
          )}
          {[repeatLabel(task), setBy].filter(Boolean).map((text) => ` · ${text}`)}
        </span>
        {task.instructions && <span className="need-text">{task.instructions}</span>}
        {task.lastCheck ? (
          <span className="meta">
            Last check {formatShortDate(task.lastCheck.doneAt)}: <CheckResult check={task.lastCheck} />
          </span>
        ) : (
          !task.done && task.lastDoneAt && <span className="meta">Last done {formatShortDate(task.lastDoneAt)}</span>
        )}
      </div>
      {checklist && !task.done && (
        <Link href={checklist} className="btn btn-secondary btn-small">
          Checklist {task.ticked.length}/{task.items.length}
        </Link>
      )}
      {mayChange(task, who) && (
        <Link href={`/hub/tasks/${task.id}`} className="btn-text" aria-label={`Edit ${task.title}`}>
          Edit
        </Link>
      )}
    </li>
  );
}
