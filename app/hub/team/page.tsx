import Link from "next/link";
import { activePeople, pageHubManager } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { isLow } from "@/lib/supplies";
import { taskCounts } from "@/lib/task-records";

// How everyone is doing, for managers. People are added and changed in Manage Team.
export default async function TeamPage() {
  const { userId } = await pageHubManager();
  const people = await activePeople();
  const ids = people.map((person) => person.id);
  const [counts, trucks] = await Promise.all([
    taskCounts(ids),
    prisma.depot.findMany({
      where: { type: "vehicle", assignedUserId: { in: ids } },
      orderBy: { name: "asc" },
      include: { supplies: { select: { count: true, alertBelow: true } } },
    }),
  ]);
  return (
    <ul className="tool-list card">
      {people.map(({ id, fullName }) => {
        const { open, today, overdue } = counts.get(id)!;
        const theirs = trucks.filter((truck) => truck.assignedUserId === id);
        const low = theirs.flatMap((truck) => truck.supplies).filter(isLow).length;
        const show = id === userId ? "" : `?show=${id}`;
        return (
          <li key={id}>
            <span className="tool-what">
              {fullName}
              <span className="meta">{theirs.map((truck) => truck.name).join(", ") || "No truck"}</span>
            </span>
            <span className="hub-figures">
              <span>
                <strong>{open}</strong> open
              </span>
              <span>
                <strong>{today}</strong> due today
              </span>
              <span className={overdue > 0 ? "is-bad" : undefined}>
                <strong>{overdue}</strong> overdue
              </span>
              <span className={low > 0 ? "is-bad" : undefined}>
                <strong>{low}</strong> low on stock
              </span>
            </span>
            <Link href={`/hub/tasks${show}`} className="btn-text" aria-label={`Tasks of ${fullName}`}>
              Tasks
            </Link>
            <Link href={`/hub/supplies${show}`} className="btn-text" aria-label={`Supplies of ${fullName}`}>
              Supplies
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
