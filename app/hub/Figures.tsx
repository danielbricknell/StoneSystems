import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { isLow } from "@/lib/supplies";
import { taskCounts } from "@/lib/task-records";

type Counts = { today: number; overdue: number };

/** What needs attention, at the top of each tab: theirs, or whoever is chosen in "Showing" (`show`). */
export async function Figures({
  personId,
  trucks,
  show = "",
  counts,
}: {
  personId: string | null; // null: a truck without a driver
  trucks: Prisma.DepotWhereInput;
  show?: string;
  counts?: Counts; // when the page has them already
}) {
  const [tasks, supplies] = await Promise.all([
    counts ?? (personId ? taskCounts([personId]).then((all) => all.get(personId)) : undefined),
    prisma.truckSupply.findMany({ where: { depot: trucks }, select: { count: true, alertBelow: true } }),
  ]);
  const low = supplies.filter(isLow).length;
  const query = show ? `?show=${encodeURIComponent(show)}` : "";
  return (
    <div className="hub-figures">
      {tasks && (
        <>
          <Link href={`/hub/tasks${query}`}>
            <strong>{tasks.today}</strong> due today
          </Link>
          <Link href={`/hub/tasks${query}`} className={tasks.overdue > 0 ? "is-bad" : undefined}>
            <strong>{tasks.overdue}</strong> overdue
          </Link>
        </>
      )}
      <Link href={`/hub/supplies${query}`} className={low > 0 ? "is-bad" : undefined}>
        <strong>{low}</strong> low on stock
      </Link>
    </div>
  );
}

/** Your own, on the tabs without "Showing". */
export const MyFigures = ({ userId }: { userId: string }) => <Figures personId={userId} trucks={{ type: "vehicle", assignedUserId: userId }} />;
