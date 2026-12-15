import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { formatEnum } from "@/lib/format";
import { businessDateString, formatTime, isDateString } from "@/lib/time";
import { workTitle } from "@/lib/time-work";
import { payPeriodContaining, payPeriodInstants, workedMinutes } from "@/lib/pay-periods";

// Timesheets → Pay period → ••• → Export: the period's time entries as CSV,
// one row per entry, for payroll. Dates and times are Eastern.

function csvCell(value: string | number): string {
  const text = String(value);
  // Quote everything; a leading = + - @ is neutralised so spreadsheets
  // don't run it as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const session = await requireSession();
  if (!(await hasPermission(session.userId, "approve_timesheets"))) {
    return new NextResponse("You don't have permission to do that.", { status: 403 });
  }

  const settings = await getSetting("timesheets.payPeriod");
  const requested = request.nextUrl.searchParams.get("period");
  const period = payPeriodContaining(isDateString(requested) ? requested : businessDateString(), settings);
  const { from, to } = payPeriodInstants(period);

  const entries = await prisma.timeEntry.findMany({
    where: { clockIn: { gte: from, lt: to } },
    orderBy: [{ user: { fullName: "asc" } }, { clockIn: "asc" }],
    include: { user: { select: { fullName: true } }, job: { select: { title: true } } },
  });

  const header = ["Team member", "Date", "Start", "End", "Break (minutes)", "Hours", "Job or category", "Billable", "Status"];
  const lines = [header.map(csvCell).join(",")];
  for (const e of entries) {
    lines.push(
      [
        e.user.fullName,
        businessDateString(e.clockIn),
        formatTime(e.clockIn),
        e.clockOut ? formatTime(e.clockOut) : "",
        e.breakMinutes ?? 0,
        (workedMinutes(e) / 60).toFixed(2),
        workTitle(e),
        e.billable ? "Yes" : "No",
        e.clockOut ? formatEnum(e.approvalStatus) : "Clocked in",
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return new NextResponse(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="timesheets-${period.start}-to-${period.end}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
