// Runs a report as the address asks for it: filters, dates and sorting. Shared
// by the page and the CSV download. Server-only.

import { param, sortFrom, sortRows, type SearchParams } from "../list-params";
import { DEFAULT_RANGE, RANGES, rangeFor } from "./ranges";
import { weekStart, type Report } from "./reports";

export async function runReport(report: Report, params: SearchParams) {
  const asked = param(params, "range");
  const rangeName = RANGES.some((range) => range.value === asked) ? asked : DEFAULT_RANGE;
  const range = report.dates
    ? rangeFor(rangeName, param(params, "from"), param(params, "to"), await weekStart())
    : { from: null, to: null };
  const chosen = Object.fromEntries(
    report.choices.map(({ name, options }) => {
      const wanted = param(params, name);
      return [name, options.some((option) => option.value === wanted) ? wanted : ""];
    }),
  );

  const result = await report.load({ range, chosen });
  const sort = sortFrom(params, result.columns.map((column) => column.key), report.sort);
  const tables = result.tables.map((table) => ({ ...table, rows: sortRows(table.rows, (row) => row.cells[sort.key], sort.dir) }));
  return { ...result, tables, rangeName, range, chosen, sort };
}
