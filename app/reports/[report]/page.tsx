import Link from "next/link";
import { notFound } from "next/navigation";
import { ListFilters } from "@/components/ListFilters";
import { ShowMore, SortHeader } from "@/components/ListParts";
import { PAGE_SIZE, listHref, param, rowsToShow, type SearchParams } from "@/lib/list-params";
import { money } from "@/lib/money";
import { RANGES } from "@/lib/reports/ranges";
import { lateBy } from "@/lib/reports/figures";
import { maySeeReport, findReport, type Card, type Cell, type Kind } from "@/lib/reports/reports";
import { runReport } from "@/lib/reports/run";
import { formatCalendarDate } from "@/lib/time";
import { pageAccess } from "@/lib/permissions";

const isNumeric = (kind?: Kind) => kind !== undefined && kind !== "text" && kind !== "date";

function show(value: Cell | undefined, kind?: Kind): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  switch (kind) {
    case "money":
      return money(n);
    case "perHour":
      return `${money(n)}/hr`;
    case "minutes":
      return `${Math.floor(Math.round(n) / 60)}:${String(Math.round(n) % 60).padStart(2, "0")}`;
    case "hours":
      return (n / 60).toFixed(2);
    case "lateBy":
      return lateBy(n);
    case "count":
      return n.toLocaleString("en-US");
    case "date":
      return formatCalendarDate(String(value), { dateStyle: "medium" });
    default:
      return String(value);
  }
}

export default async function ReportPage({ params, searchParams }: { params: { report: string }; searchParams: SearchParams }) {
  await pageAccess((a) => maySeeReport(a, params.report));
  const report = findReport(params.report);
  if (!report) notFound();

  const path = `/reports/${report.slug}`;
  const { columns, cards, overview, tables, rangeName, range, chosen, sort } = await runReport(report, searchParams);
  const day = (value: string | null) => value && formatCalendarDate(value, { dateStyle: "medium" });
  const limit = rowsToShow(searchParams);
  const kept = { sort: param(searchParams, "sort"), dir: param(searchParams, "dir") };

  // A card filters by the first of the report's choices; clicking it again shows everything.
  const main = report.choices[0]?.name ?? "";
  const isChosen = (card: Card) => card.filter === chosen[main];
  const filterHref = (card: Card) => listHref(path, searchParams, { [main]: isChosen(card) ? null : card.filter!, show: null });

  return (
    <main>
      <p className="meta">
        <Link href="/reports">← Reports</Link>
      </p>
      <div className="page-header">
        <h1>{report.title}</h1>
        <a href={listHref(`${path}/export`, searchParams, { show: null })} className="btn btn-secondary">
          Export (CSV)
        </a>
      </div>
      <p className="meta">
        {report.about}
        {report.dates && (range.from || range.to) && (
          <>
            {" "}
            · {day(range.from) ?? "Start"} to {day(range.to) ?? "now"}
          </>
        )}
      </p>

      <div className="overview-grid">
        {cards.map((card) => {
          const inside = (
            <>
              <p className="overview-title">{card.label}</p>
              <p className="overview-value">
                {show(card.value, card.kind)}
                {card.count !== undefined && <span className="workflow-amount">({card.count.toLocaleString("en-US")})</span>}
              </p>
            </>
          );
          return card.filter ? (
            <Link
              key={card.label}
              href={filterHref(card)}
              className={`overview-card report-card${isChosen(card) ? " active" : ""}`}
              aria-current={isChosen(card) ? "true" : undefined}
            >
              {inside}
            </Link>
          ) : (
            <section key={card.label} className="overview-card" aria-label={card.label}>
              {inside}
            </section>
          );
        })}
      </div>
      {overview && overview.lines.length > 0 && (
        <section className="overview-card report-overview" aria-label={overview.title}>
          <p className="overview-title">{overview.title}</p>
          <ul>
            {overview.lines.map((line) => {
              const inside = (
                <>
                  <span>
                    {line.label}
                    {line.count !== undefined && ` (${line.count})`}
                  </span>
                  <span className="meta">{show(line.value, line.kind)}</span>
                </>
              );
              return (
                <li key={line.label}>
                  {line.filter ? (
                    <Link
                      href={filterHref(line)}
                      className={`overview-link${isChosen(line) ? " active" : ""}`}
                      aria-current={isChosen(line) ? "true" : undefined}
                    >
                      {inside}
                    </Link>
                  ) : (
                    <span className="report-line">{inside}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(report.dates || report.choices.length > 0) && (
        <ListFilters
          action={path}
          keep={{ ...kept, ...(rangeName === "custom" ? { from: param(searchParams, "from"), to: param(searchParams, "to") } : {}) }}
          filters={[
            ...(report.dates
              ? [{ name: "range", label: report.dates, value: rangeName, options: RANGES.map(({ value, label }) => ({ value, label })) }]
              : []),
            ...report.choices.map((choice) => ({ ...choice, value: chosen[choice.name] ?? "" })),
          ]}
        />
      )}
      {report.dates && rangeName === "custom" && (
        <form action={path} className="form-inline report-dates">
          <input type="hidden" name="range" value="custom" />
          {Object.entries({ ...kept, ...chosen }).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null))}
          <label>
            From <input key={`from:${range.from}`} type="date" name="from" defaultValue={range.from ?? ""} />
          </label>
          <label>
            To <input key={`to:${range.to}`} type="date" name="to" defaultValue={range.to ?? ""} />
          </label>
          <button type="submit" className="btn btn-secondary">
            Apply
          </button>
        </form>
      )}

      {tables.map(({ title, note, rows, totals, totalLabel }) => (
        <section key={title ?? "main"}>
          {title && <h2>{title}</h2>}
          {note && <p className="meta">{note}</p>}
          {rows.length === 0 ? (
            <p className="empty">Nothing to show.</p>
          ) : (
            <div className="table-scroll">
              <table className={rows.some((row) => row.href) ? "table-clickable" : undefined}>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <SortHeader
                        key={column.key}
                        path={path}
                        params={searchParams}
                        sort={sort}
                        column={column.key}
                        className={isNumeric(column.kind) ? "num" : undefined}
                      >
                        {column.label}
                      </SortHeader>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((row) => (
                    <tr key={row.id}>
                      {columns.map((column, i) => {
                        const text = show(row.cells[column.key], column.kind);
                        return (
                          <td key={column.key} className={isNumeric(column.kind) ? "num" : column.kind === "date" ? "nowrap" : "cell-text"}>
                            {i === 0 && row.href ? (
                              <Link href={row.href} className="row-link">
                                {text}
                              </Link>
                            ) : (
                              text
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
                {totals && (
                  <tfoot>
                    <tr>
                      {columns.map((column, i) => (
                        <td key={column.key} className={isNumeric(column.kind) ? "num" : undefined}>
                          <strong>{i === 0 ? totalLabel ?? "Total" : column.key in totals ? show(totals[column.key], column.kind) : ""}</strong>
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
          <ShowMore path={path} params={searchParams} shown={Math.min(limit, rows.length)} total={rows.length} step={PAGE_SIZE} />
        </section>
      ))}
    </main>
  );
}
