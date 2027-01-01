import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { findReport, maySeeReport, type Cell, type Kind } from "@/lib/reports/reports";
import { runReport } from "@/lib/reports/run";
import { businessDateString } from "@/lib/time";
import { getAccess } from "@/lib/permissions";

// Reports → Export (CSV): every row of the report, with the same filters and sorting.

function csvCell(value: Cell | undefined, kind?: Kind): string {
  if (typeof value === "number") return kind === "minutes" || kind === "hours" ? (value / 60).toFixed(2) : String(value);
  const text = value ?? "";
  // Quote everything; a leading = + - @ is neutralised so spreadsheets
  // don't run it as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest, { params }: { params: { report: string } }) {
  const session = await requireSession();
  if (!maySeeReport(await getAccess(session.userId), params.report)) {
    return new NextResponse("You don't have permission to do that.", { status: 403 });
  }
  const report = findReport(params.report);
  if (!report) return new NextResponse("Unknown report.", { status: 404 });

  const { columns, tables } = await runReport(report, Object.fromEntries(request.nextUrl.searchParams));
  const lines = [columns.map(({ label, kind }) => csvCell(kind === "minutes" ? `${label} (hours)` : kind === "lateBy" ? `${label} (days)` : label)).join(",")];
  for (const { title, rows, totals, totalLabel } of tables) {
    if (title) lines.push(csvCell(title));
    for (const row of rows) lines.push(columns.map(({ key, kind }) => csvCell(row.cells[key], kind)).join(","));
    if (totals) lines.push(columns.map(({ key, kind }, i) => csvCell(i === 0 ? totalLabel ?? "Total" : totals[key], kind)).join(","));
  }

  return new NextResponse(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${report.slug}-${businessDateString()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
