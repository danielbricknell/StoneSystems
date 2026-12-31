import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { money } from "@/lib/money";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ListOverview, ShowMore, SortHeader, isFiltered } from "@/components/ListParts";
import {
  PAGE_SIZE,
  listHref,
  matchesSearch,
  param,
  rowsToShow,
  sortFrom,
  sortRows,
  type SearchParams,
} from "@/lib/list-params";
import { totalsFor } from "@/lib/totals";
import { hasDate } from "@/lib/visits";
import { JOB_LIST_STATUSES, JOB_STATUS_TONES, JOB_TYPES, jobEndsSoon, jobListDate, jobListStatus, jobStatusLabel } from "@/lib/work-status";
import { addCalendarDays, businessDateString, formatDate, startOfBusinessDay } from "@/lib/time";
import { OPEN_REMINDERS } from "@/lib/recurring-billing";

const PATH = "/jobs";
const STATUS_ORDER = JOB_LIST_STATUSES.map((s) => s.value as string);
const ENDING = "ending"; // not a status of its own: a job is also late, upcoming, ...

export default async function JobsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireSession();
  const [jobs, canEditJobs, canViewFinancials] = await Promise.all([
    prisma.job.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        customer: true,
        property: true,
        lineItems: { select: { lineTotal: true, taxable: true } },
        appointments: { select: { startTime: true, endTime: true, status: true } },
        invoiceReminders: OPEN_REMINDERS,
      },
    }),
    hasPermission(session.userId, "edit_jobs"),
    hasPermission(session.userId, "view_financials"),
  ]);

  const now = new Date();
  const rows = jobs.map((job) => ({
    job,
    status: jobListStatus(job, now),
    date: jobListDate(job),
    total: totalsFor(job.lineItems, job).total,
  }));

  // "Active" (from Home) is everything that isn't archived.
  const status = param(searchParams, "status");
  const type = param(searchParams, "type");
  const q = param(searchParams, "q");
  const sortKeys = ["customer", "number", "schedule", "status", ...(canViewFinancials ? ["total"] : [])];
  const sort = sortFrom(searchParams, sortKeys, { key: "status", dir: "asc" });

  const filtered = rows.filter(
    ({ job, ...row }) =>
      (!status ||
        (status === "active" ? row.status !== "archived" : status === ENDING ? jobEndsSoon(job, now) : row.status === status)) &&
      (!type || job.type === type) &&
      matchesSearch(q, [`#${job.number}`, job.title, job.description, job.customer.name, job.property.label, job.property.address]),
  );
  const sorted = sortRows(
    filtered,
    (row) =>
      sort.key === "customer"
        ? row.job.customer.name
        : sort.key === "number"
          ? row.job.number
          : sort.key === "schedule"
            ? row.date
            : sort.key === "total"
              ? row.total
              : STATUS_ORDER.indexOf(row.status),
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));

  const today = businessDateString(now);
  const todayStart = startOfBusinessDay(today);
  const monthAgo = startOfBusinessDay(addCalendarDays(today, -30));
  const monthAhead = startOfBusinessDay(addCalendarDays(today, 31));
  const visits = jobs.flatMap((job) => job.appointments).filter(hasDate);
  const recent = visits.filter((v) => v.startTime >= monthAgo && v.startTime < todayStart).length;
  const upcoming = visits.filter((v) => v.startTime >= todayStart && v.startTime < monthAhead).length;

  return (
    <main>
      <div className="page-header">
        <h1>Jobs</h1>
        {canEditJobs && (
          <Link href="/jobs/new" className="btn">
            New Job
          </Link>
        )}
      </div>

      <ListOverview
        items={[
          {
            label: "Ending within 30 days",
            count: jobs.filter((job) => jobEndsSoon(job, now)).length,
            href: listHref(PATH, {}, { status: ENDING }),
            active: status === ENDING,
          },
          ...(["late", "requires_invoicing", "action_required", "unscheduled"] as const).map((value) => ({
            label: jobStatusLabel(value),
            count: rows.filter((row) => row.status === value).length,
            href: listHref(PATH, {}, { status: value }),
            active: status === value,
          })),
        ]}
        stats={[
          { title: "Recent visits", note: "Past 30 days", value: String(recent) },
          { title: "Visits scheduled", note: "Next 30 days", value: String(upcoming) },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["status", "type", "q"]) ? "Filtered jobs" : "All jobs"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search jobs"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [{ value: "", label: "All" }, { value: "active", label: "Active" }, { value: ENDING, label: "Ending within 30 days" }, ...JOB_LIST_STATUSES.filter((s) => s.value !== "ongoing")],
          },
          {
            name: "type",
            label: "Job type",
            value: type,
            options: [{ value: "", label: "All" }, ...JOB_TYPES],
          },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">
          {jobs.length === 0 ? "No jobs yet. Create one once you have a customer and property." : "No jobs match."}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="customer">
                  Customer
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="number">
                  Number
                </SortHeader>
                <th>Job</th>
                <th>Property</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="schedule">
                  Schedule
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="status">
                  Status
                </SortHeader>
                {canViewFinancials && (
                  <SortHeader path={PATH} params={searchParams} sort={sort} column="total" className="num">
                    Total
                  </SortHeader>
                )}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ job, ...row }) => (
                <tr key={job.id}>
                  <td className="cell-text">
                    <Link href={`/jobs/${job.id}`} className="row-link">
                      {job.customer.name}
                    </Link>
                  </td>
                  <td className="nowrap">#{job.number}</td>
                  <td className="cell-text">{job.title}</td>
                  <td className="cell-text">{job.property.label ?? job.property.address ?? "—"}</td>
                  <td className="nowrap">{row.date ? formatDate(row.date) : "—"}</td>
                  <td>
                    <span className={JOB_STATUS_TONES[row.status]}>{jobStatusLabel(row.status)}</span>
                  </td>
                  {canViewFinancials && <td className="num">{money(row.total)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ShowMore path={PATH} params={searchParams} shown={shown.length} total={sorted.length} step={PAGE_SIZE} />
    </main>
  );
}
