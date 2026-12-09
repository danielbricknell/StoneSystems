import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  addCalendarDays,
  addCalendarMonths,
  businessDateString,
  calendarDayOfMonth,
  daysInCalendarMonth,
  formatCalendarDate,
  isDateString,
  startOfBusinessDay,
  startOfCalendarMonth,
  startOfCalendarWeek,
} from "@/lib/time";

const SYSTEM_USER_EMAIL = "system@internal.local";
// Days are Eastern calendar dates ("YYYY-MM-DD"); each runs from Eastern
// midnight to the next Eastern midnight, whatever the server's time zone.
function parseDateParam(value: string | undefined): string {
  return isDateString(value) ? value : businessDateString();
}

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: { depot?: string; week?: string; view?: string };
}) {
  const view = searchParams.view === "month" ? "month" : "week";
  const refDate = parseDateParam(searchParams.week);

  const firstDay = view === "month" ? startOfCalendarMonth(refDate) : startOfCalendarWeek(refDate);
  const days = Array.from(
    { length: view === "month" ? daysInCalendarMonth(firstDay) : 7 },
    (_, i) => addCalendarDays(firstDay, i),
  );
  const rangeStart = startOfBusinessDay(firstDay);
  const rangeEnd = startOfBusinessDay(addCalendarDays(firstDay, days.length));

  const selectedDepotId = searchParams.depot ?? "";

  const depots = await prisma.depot.findMany({
    where: { type: "office" },
    orderBy: { name: "asc" },
  });

  const technicians = await prisma.user.findMany({
    where: {
      active: true,
      email: { not: SYSTEM_USER_EMAIL },
      ...(selectedDepotId ? { depotId: selectedDepotId } : {}),
    },
    orderBy: { fullName: "asc" },
  });

  const appointments = technicians.length
    ? await prisma.appointment.findMany({
        where: {
          userId: { in: technicians.map((tech) => tech.id) },
          startTime: { lt: rangeEnd },
          endTime: { gte: rangeStart },
        },
        include: { job: true },
      })
    : [];

  const appointmentsByUser = new Map<string, typeof appointments>();
  for (const appointment of appointments) {
    const list = appointmentsByUser.get(appointment.userId) ?? [];
    list.push(appointment);
    appointmentsByUser.set(appointment.userId, list);
  }

  const prevHref =
    view === "month"
      ? `/schedule?depot=${selectedDepotId}&view=month&week=${addCalendarMonths(firstDay, -1)}`
      : `/schedule?depot=${selectedDepotId}&view=week&week=${addCalendarDays(firstDay, -7)}`;
  const nextHref =
    view === "month"
      ? `/schedule?depot=${selectedDepotId}&view=month&week=${addCalendarMonths(firstDay, 1)}`
      : `/schedule?depot=${selectedDepotId}&view=week&week=${addCalendarDays(firstDay, 7)}`;
  const weekViewHref = `/schedule?depot=${selectedDepotId}&view=week&week=${firstDay}`;
  const monthViewHref = `/schedule?depot=${selectedDepotId}&view=month&week=${firstDay}`;

  return (
    <main>
      <div className="page-header">
        <h1>Schedule</h1>
      </div>

      <div className="card">
        <form className="form-inline" method="get">
          <div className="field">
            <label htmlFor="depot">Depot</label>
            <select id="depot" name="depot" defaultValue={selectedDepotId}>
              <option value="">All depots</option>
              {depots.map((depot) => (
                <option key={depot.id} value={depot.id}>
                  {depot.name}
                </option>
              ))}
            </select>
          </div>
          <input type="hidden" name="view" value={view} />
          <input type="hidden" name="week" value={searchParams.week ?? ""} />
          <button type="submit" className="btn btn-secondary">
            Filter
          </button>
        </form>
      </div>

      <div className="page-header">
        <div className="checkbox-list">
          <Link href={weekViewHref} className={view === "week" ? "btn" : "btn btn-secondary"}>
            Week
          </Link>
          <Link href={monthViewHref} className={view === "month" ? "btn" : "btn btn-secondary"}>
            Month
          </Link>
        </div>
        <span className="meta">
          {view === "month"
            ? formatCalendarDate(firstDay, { month: "long", year: "numeric" })
            : `${formatCalendarDate(firstDay, { dateStyle: "medium" })} – ${formatCalendarDate(
                addCalendarDays(firstDay, 6),
                { dateStyle: "medium" },
              )}`}
        </span>
      </div>

      <div className="page-header">
        <Link href={prevHref}>← Previous {view === "month" ? "month" : "week"}</Link>
        <Link href={nextHref}>Next {view === "month" ? "month" : "week"} →</Link>
      </div>

      {technicians.length === 0 ? (
        <p className="empty">
          No team members{selectedDepotId ? " at this depot" : ""} yet.{" "}
          <Link href="/users/new">Add one →</Link>
        </p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Technician</th>
                {days.map((day) => (
                  <th
                    key={day}
                    title={formatCalendarDate(day, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    })}
                  >
                    {view === "month"
                      ? calendarDayOfMonth(day)
                      : formatCalendarDate(day, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {technicians.map((tech) => {
                const techAppointments = appointmentsByUser.get(tech.id) ?? [];
                return (
                  <tr key={tech.id}>
                    <td>{tech.fullName}</td>
                    {days.map((day) => {
                      const dayStart = startOfBusinessDay(day);
                      const dayEnd = startOfBusinessDay(addCalendarDays(day, 1));
                      const dayAppointments = techAppointments.filter(
                        (a) => a.startTime < dayEnd && a.endTime > dayStart,
                      );
                      return (
                        <td key={day}>
                          {dayAppointments.map((appointment) => (
                            <div key={appointment.id}>
                              <Link href={`/jobs/${appointment.jobId}`}>
                                {appointment.job.title}
                              </Link>
                            </div>
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
