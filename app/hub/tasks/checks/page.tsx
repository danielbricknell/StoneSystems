import Link from "next/link";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ShowMore } from "@/components/ListParts";
import { activePeople, pageHub } from "@/lib/hub";
import { PAGE_SIZE, param, rowsToShow, type SearchParams } from "@/lib/list-params";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/time";
import { CheckResult } from "../TaskItem";

const PATH = "/hub/tasks/checks";

// Every finished checklist, also of tasks that were deleted since. People see
// their own; managers see everyone's.
export default async function PastChecksPage({ searchParams }: { searchParams: SearchParams }) {
  const { userId, manages } = await pageHub();
  const people = manages
    ? await prisma.user.findMany({ where: { taskChecks: { some: {} } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } })
    : [];
  const active = manages ? await activePeople() : [];
  const chosen = [...people, ...active].find((p) => p.id === param(searchParams, "person"));
  const options = chosen && !people.some((p) => p.id === chosen.id) ? [...people, chosen] : people;
  const onlyBad = param(searchParams, "result") === "problems";
  const where = {
    ...(manages ? (chosen ? { userId: chosen.id } : {}) : { userId }),
    ...(onlyBad ? { OR: [{ problems: { not: null } }, { NOT: { missed: { isEmpty: true } } }] } : {}),
  };
  const [total, checks] = await Promise.all([
    prisma.taskCheck.count({ where }),
    prisma.taskCheck.findMany({
      where,
      orderBy: { doneAt: "desc" },
      take: rowsToShow(searchParams),
      include: { user: { select: { fullName: true } }, doneBy: { select: { fullName: true } } },
    }),
  ]);

  return (
    <>
      <Link href={chosen && chosen.id !== userId ? `/hub/tasks?show=${chosen.id}` : "/hub/tasks"} className="back-link" aria-label="Back to Tasks">
        ‹
      </Link>
      <ListHeading title="Past checks" count={total} />
      <ListFilters
        action={PATH}
        filters={[
          ...(manages
            ? [
                {
                  name: "person",
                  label: "Person",
                  value: chosen?.id ?? "",
                  options: [{ value: "", label: "Everyone" }, ...options.map((p) => ({ value: p.id, label: p.id === userId ? "Me" : p.fullName }))],
                },
              ]
            : []),
          {
            name: "result",
            label: "Result",
            value: onlyBad ? "problems" : "",
            options: [
              { value: "", label: "All" },
              { value: "problems", label: "Missed or problems" },
            ],
          },
        ]}
      />
      {checks.length === 0 ? (
        <p className="empty">{onlyBad || chosen ? "No checks match." : "No checklists finished yet."}</p>
      ) : (
        <ul className="tool-list card">
          {checks.map((check) => (
            <li key={check.id}>
              <div className="tool-what">
                {check.title}
                <span className="meta">
                  {[
                    manages && check.user.fullName,
                    check.truck,
                    formatDateTime(check.doneAt),
                    check.doneById !== check.userId && `finished by ${check.doneBy.fullName}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="need-text">
                  <CheckResult check={check} />
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ShowMore path={PATH} params={searchParams} shown={checks.length} total={total} step={PAGE_SIZE} />
    </>
  );
}
