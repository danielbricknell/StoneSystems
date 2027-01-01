import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { ListFilters } from "@/components/ListFilters";
import { listHref, param, type SearchParams } from "@/lib/list-params";
import { assessmentStatus, visitIsLate } from "@/lib/work-status";
import { WITH_TEAM, hasDate, teamNames, visitHours } from "@/lib/visits";
import {
  addCalendarDays,
  addCalendarMonths,
  businessDateString,
  calendarDayOfMonth,
  daysInCalendarMonth,
  formatCalendarDate,
  formatDate,
  formatShortDate,
  isDateString,
  startOfBusinessDay,
  startOfCalendarMonth,
  startOfCalendarWeek,
  toBusinessDateTimeInput,
} from "@/lib/time";
import { ScheduleBoard, type BoardGroup, type BoardVisit } from "./ScheduleBoard";
import { can, pageLevel } from "@/lib/permissions";

const PATH = "/schedule";
const VIEWS = [
  { key: "month", label: "Month" },
  { key: "week", label: "Week" },
  { key: "day", label: "Day" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const TYPE_FILTERS = [
  { value: "", label: "All" },
  { value: "visits", label: "Visits" },
  { value: "requests", label: "Requests" },
];

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "open", label: "Not completed" },
  { value: "late", label: "Overdue" },
  { value: "done", label: "Completed" },
];

function minutesOf(date: Date): number {
  const time = toBusinessDateTimeInput(date).slice(11);
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function rangeTitle(view: View, days: string[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  if (view === "month") return formatCalendarDate(first, { month: "long", year: "numeric" });
  if (view === "day") {
    return formatCalendarDate(first, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }
  const start = formatCalendarDate(first, { month: "short", day: "numeric" });
  return `${start} – ${formatCalendarDate(last, { dateStyle: "medium" })}`;
}

export default async function SchedulePage({ searchParams }: { searchParams: SearchParams }) {
  const session = await pageLevel("schedule", "view_own");
  const [settings, canEdit] = await Promise.all([
    getSetting("schedule.view"),
    can(session.userId, "schedule", "edit_all"),
  ]);

  // Days are Eastern calendar dates; each runs from Eastern midnight to the
  // next, whatever the server's time zone.
  const today = businessDateString();
  const view: View = VIEWS.find((v) => v.key === param(searchParams, "view"))?.key ?? "week";
  const requested = param(searchParams, "date");
  const date = isDateString(requested) ? requested : today;
  const first =
    view === "month" ? startOfCalendarMonth(date) : view === "week" ? startOfCalendarWeek(date, settings.weekStartsOn) : date;
  const dayCount = view === "month" ? daysInCalendarMonth(first) : view === "week" ? 7 : 1;
  const days = Array.from({ length: dayCount }, (_, i) => addCalendarDays(first, i));
  const step = (direction: 1 | -1) =>
    view === "month" ? addCalendarMonths(first, direction) : addCalendarDays(first, direction * dayCount);

  const depotId = param(searchParams, "office");
  // People who may only see their own schedule get just themselves.
  const personId = canEdit ? param(searchParams, "person") : session.userId;
  const status = param(searchParams, "status");
  const type = param(searchParams, "type");
  const showUnscheduled = param(searchParams, "unscheduled") === "1";

  const team = await prisma.user.findMany({
    where: { active: true, email: { not: SYSTEM_USER_EMAIL }, ...(canEdit ? {} : { id: session.userId }) },
    orderBy: { fullName: "asc" },
    include: { depot: true },
  });
  const people = team.filter((u) => (!depotId || u.depotId === depotId) && (!personId || u.id === personId));

  const inView = {
    // Visits nobody is on yet show too, unless looking at one person.
    OR: [
      { team: { some: { userId: { in: people.map((u) => u.id) } } } },
      ...(personId ? [] : [{ team: { none: {} } }]),
    ],
    startTime: { lt: startOfBusinessDay(addCalendarDays(first, dayCount)) },
    endTime: { gt: startOfBusinessDay(first) },
  };
  const [found, jobsWithoutVisits, undatedVisits, foundAssessments, undatedAssessments] = await Promise.all([
    prisma.appointment.findMany({
      where: inView,
      orderBy: { startTime: "asc" },
      include: { ...WITH_TEAM, job: { include: { customer: true } } },
    }),
    prisma.job.findMany({
      where: { status: { in: ["new", "scheduled", "in_progress"] }, appointments: { none: {} } },
      orderBy: { createdAt: "asc" },
      include: { customer: true },
    }),
    // Visits that still have to be given a date.
    prisma.appointment.findMany({
      where: { startTime: null, status: { not: "done" }, job: { status: { in: ["new", "scheduled", "in_progress"] } } },
      orderBy: { createdAt: "asc" },
      include: { ...WITH_TEAM, job: { include: { customer: true } } },
    }),
    prisma.assessment.findMany({
      where: inView,
      orderBy: { startTime: "asc" },
      include: { ...WITH_TEAM, request: { include: { matchedCustomer: true } } },
    }),
    prisma.assessment.findMany({
      where: { startTime: null, completedAt: null, request: { status: "new" } },
      orderBy: { createdAt: "asc" },
      include: { ...WITH_TEAM, request: { include: { matchedCustomer: true } } },
    }),
  ]);
  const unscheduledJobs = type === "requests" || !canEdit ? [] : jobsWithoutVisits;
  const unscheduledVisits = type === "requests" || !canEdit ? [] : undatedVisits;
  const unscheduledAssessments = type === "visits" || !canEdit ? [] : undatedAssessments;
  // Assessments are booked like visits, but belong to a request.
  const ofRequest = ({ request }: (typeof foundAssessments)[number]) => ({
    href: `/service-requests/${request.id}`,
    title: request.title ?? "Request",
    customer: request.matchedCustomer?.name ?? request.customerName ?? "No name",
  });
  const visits = [
    ...(type === "requests"
      ? []
      : found.map((visit) => ({
          ...visit,
          kind: "visit" as const,
          href: `/jobs/${visit.jobId}`,
          title: visit.job.title,
          customer: visit.job.customer.name,
        }))),
    ...(type === "visits"
      ? []
      : foundAssessments.map((assessment) => ({
          ...assessment,
          ...ofRequest(assessment),
          kind: "assessment" as const,
          status: assessmentStatus(assessment),
        }))),
  ]
    .filter(hasDate)
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

  // Grouped by depot, which is how the crews are set up.
  const groups: BoardGroup[] = [];
  for (const user of people) {
    let group = groups.find((g) => g.id === user.depotId);
    if (!group) groups.push((group = { id: user.depotId, name: user.depot.name, people: [] }));
    group.people.push({ id: user.id, name: user.fullName });
  }
  groups.sort((a, b) => a.name.localeCompare(b.name));

  const dayOf = days.map((day) => ({
    day,
    start: startOfBusinessDay(day),
    end: startOfBusinessDay(addCalendarDays(day, 1)),
  }));
  const board: BoardVisit[] = visits
    .map((visit): BoardVisit => {
      const sameDay = businessDateString(visit.startTime) === businessDateString(visit.endTime);
      return {
        kind: visit.kind,
        id: visit.id,
        href: visit.href,
        userIds: visit.team.map((member) => member.userId),
        team: teamNames(visit.team),
        days: dayOf.filter((d) => visit.startTime < d.end && visit.endTime > d.start).map((d) => d.day),
        time: sameDay
          ? visitHours(visit)
          : `${formatShortDate(visit.startTime)} – ${formatShortDate(visit.endTime)}${visit.allDay ? ", Anytime" : ""}`,
        title: visit.title,
        customer: visit.customer,
        state: visit.status === "done" ? "done" : visitIsLate(visit) ? "late" : "open",
        anytime: visit.allDay,
        from: visit.startTime <= dayOf[0].start ? 0 : minutesOf(visit.startTime),
        to: visit.endTime >= dayOf[0].end ? 24 * 60 : minutesOf(visit.endTime),
      };
    })
    .filter(
      (visit) =>
        !status || (status === "open" ? visit.state !== "done" : visit.state === status),
    );

  // Day view widens to fit a visit outside the usual hours.
  const hours = { start: settings.dayStartHour, end: settings.dayEndHour };
  if (view === "day") {
    for (const visit of board) {
      if (visit.anytime) continue;
      hours.start = Math.min(hours.start, Math.floor(visit.from / 60));
      hours.end = Math.max(hours.end, Math.ceil(visit.to / 60));
    }
    // No set time: right across the day.
    for (const visit of board) {
      if (visit.anytime) Object.assign(visit, { from: hours.start * 60, to: hours.end * 60 });
    }
  }

  const depots = Array.from(new Map(team.map((u) => [u.depotId, u.depot.name]))).sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const keep = { view, date, unscheduled: showUnscheduled ? "1" : "" };
  const unit = view === "day" ? "day" : view;

  return (
    <main>
      <div className="page-header">
        <h1>Schedule</h1>
        {canEdit && (
          <Link href="/jobs/new" className="btn">
            New Job
          </Link>
        )}
      </div>

      <div className="schedule-toolbar">
        <div className="schedule-dates">
          <Link href={listHref(PATH, searchParams, { date: step(-1) })} className="icon-btn" aria-label={`Previous ${unit}`}>
            ‹
          </Link>
          <Link href={listHref(PATH, searchParams, { date: step(1) })} className="icon-btn" aria-label={`Next ${unit}`}>
            ›
          </Link>
          <h2 className="period-title">{rangeTitle(view, days)}</h2>
          <Link href={listHref(PATH, searchParams, { date: null })} className="btn btn-secondary">
            Today
          </Link>
        </div>
        <div className="schedule-dates">
          <Link
            href={listHref(PATH, searchParams, { unscheduled: showUnscheduled ? null : "1" })}
            className={`btn btn-secondary${showUnscheduled ? " is-on" : ""}`}
            aria-pressed={showUnscheduled}
            role="button"
          >
            Unscheduled ({unscheduledJobs.length + unscheduledVisits.length + unscheduledAssessments.length})
          </Link>
          <nav className="segmented" aria-label="Calendar view">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={listHref(PATH, searchParams, { view: v.key, date })}
                className={v.key === view ? "active" : "segment"}
                aria-current={v.key === view ? "page" : undefined}
              >
                {v.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <ListFilters
        action={PATH}
        keep={keep}
        filters={[
          {
            name: "office",
            label: "Office",
            value: depotId,
            options: [{ value: "", label: "All" }, ...depots.map(([value, label]) => ({ value, label }))],
          },
          {
            name: "person",
            label: "Team",
            value: personId,
            options: [{ value: "", label: "All" }, ...team.map((u) => ({ value: u.id, label: u.fullName }))],
          },
          { name: "type", label: "Type", value: type, options: TYPE_FILTERS },
          { name: "status", label: "Status", value: status, options: STATUS_FILTERS },
        ]}
      />

      {people.length === 0 ? (
        <p className="empty">No team members match.</p>
      ) : (
        <ScheduleBoard
          view={view}
          canEdit={canEdit}
          hours={hours}
          groups={groups}
          showUnassigned={!personId}
          visits={board}
          days={days.map((day) => {
            const weekday = formatCalendarDate(day, { weekday: "short" });
            return {
              key: day,
              href: listHref(PATH, searchParams, { view: "day", date: day }),
              label: view === "month" ? String(calendarDayOfMonth(day)) : `${weekday} ${calendarDayOfMonth(day)}`,
              title: formatCalendarDate(day, { weekday: "long", month: "long", day: "numeric" }),
              isToday: day === today,
              isWeekend: weekday === "Sat" || weekday === "Sun",
            };
          })}
          unscheduled={
            showUnscheduled
              ? [
                  ...unscheduledAssessments.map((assessment) => ({
                    ...ofRequest(assessment),
                    kind: "assessment" as const,
                    id: assessment.id,
                    note: ["Assessment", teamNames(assessment.team), assessment.instructions].filter(Boolean).join(" · "),
                  })),
                  ...unscheduledVisits.map((visit) => ({
                    kind: "visit" as const,
                    id: visit.id,
                    href: canEdit ? `/jobs/${visit.jobId}/visits/${visit.id}` : `/jobs/${visit.jobId}`,
                    title: visit.job.title,
                    customer: visit.job.customer.name,
                    note: [teamNames(visit.team), visit.instructions].filter(Boolean).join(" · "),
                  })),
                  ...unscheduledJobs.map((job) => ({
                    kind: "job" as const,
                    id: job.id,
                    href: `/jobs/${job.id}`,
                    title: job.title,
                    customer: job.customer.name,
                    note: job.scheduledStart ? `Planned for ${formatDate(job.scheduledStart)}, no visit yet` : "No visit yet",
                  })),
                ]
              : null
          }
        />
      )}
    </main>
  );
}
