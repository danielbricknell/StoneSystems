import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { formatEnum } from "@/lib/format";
import { businessDateString, formatTime } from "@/lib/time";
import { workTitle } from "@/lib/time-work";
import { workedMinutes } from "@/lib/hours";
import { clockedInDuring, quickRanges, readRange } from "../range";

// Timesheets → By person → Export: time entries as CSV, for one person or
// (with no person in the address) everyone,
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

  const params = request.nextUrl.searchParams;
  const personId = params.get("person");
  const person = personId
    ? await prisma.user.findUnique({ where: { id: personId }, select: { id: true, fullName: true } }).catch(() => null)
    : null;
  if (personId && !person) return new NextResponse("Unknown team member.", { status: 404 });
  const range = readRange(params.get("from") ?? "", params.get("to") ?? "", (await quickRanges())[0]);

  const entries = await prisma.timeEntry.findMany({
    where: { userId: person?.id, clockIn: clockedInDuring(range) },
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

  const name = person
    ? person.fullName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "team-member"
    : "everyone";
  return new NextResponse(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="timesheet-${name}-${range.from}-to-${range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
