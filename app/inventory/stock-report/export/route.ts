import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { businessDateString } from "@/lib/time";
import { STOCK_FILTERS, STOCK_STATUS_LABELS, type StockFilter, stockReport } from "@/lib/stock-report";
import { has } from "@/lib/permissions";

// Inventory → Stock Report → Export (CSV): the rows the report shows, with
// the same filters, for a stocktake or the accountant.

function csvCell(value: string | number | null): string {
  // Numbers (including negative stock) are written as plain numbers.
  if (typeof value === "number") return String(value);
  const text = value ?? "";
  // Quote everything; a leading = + - @ is neutralised so spreadsheets
  // don't run it as a formula.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

const amount = (n: number | null) => (n === null ? null : Number(n.toFixed(2)));
const unitAmount = (n: number | null) => (n === null ? null : Number(n.toFixed(4)));

export async function GET(request: NextRequest) {
  const session = await requireSession();
  if (!(await has(session.userId, "inventory")) || !(await has(session.userId, "jobCosting"))) {
    return new NextResponse("You don't have permission to do that.", { status: 403 });
  }

  const params = request.nextUrl.searchParams;
  const status = STOCK_FILTERS.includes(params.get("status") as StockFilter)
    ? (params.get("status") as StockFilter)
    : "all";
  const { rows, totals } = await stockReport({
    status,
    depotId: params.get("location") || null,
    q: params.get("q") ?? "",
  });

  const header = ["Name", "SKU", "Location", "On hand", "Status", "Unit cost", "Value at cost", "Unit price", "Value at price"];
  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.name,
        row.sku,
        row.depot,
        row.onHand,
        STOCK_STATUS_LABELS[row.status],
        unitAmount(row.unitCost),
        amount(row.valueAtCost),
        unitAmount(row.unitPrice),
        amount(row.valueAtPrice),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  lines.push(
    ["Total", null, null, totals.units, null, null, amount(totals.valueAtCost), null, amount(totals.valueAtPrice)]
      .map(csvCell)
      .join(","),
  );

  return new NextResponse(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stock-report-${businessDateString()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
