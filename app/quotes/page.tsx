import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { statusBadgeClass } from "@/lib/format";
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
import { DATE_FILTERS, inDateFilter } from "@/lib/date-filter";
import { QUOTE_STATUS_LABELS, quoteStatusLabel } from "@/lib/work-status";
import { addCalendarDays, businessDateString, formatDate, startOfBusinessDay } from "@/lib/time";
import { can, pageLevel } from "@/lib/permissions";

const PATH = "/quotes";
// Jobber lists the ones that need something done first.
const STATUS_ORDER = ["draft", "sent", "changes_requested", "accepted", "converted", "expired"];

export default async function QuotesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await pageLevel("quotes", "view");
  const canEdit = await can(session.userId, "quotes", "edit");

  const quotes = await prisma.quote.findMany({
    orderBy: { createdAt: "desc" },
    include: { customer: true, property: true, creator: true },
  });

  const status = param(searchParams, "status");
  const date = param(searchParams, "date");
  const person = param(searchParams, "person");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["customer", "number", "created", "status", "total"], { key: "status", dir: "asc" });

  const filtered = quotes.filter(
    (quote) =>
      (!status || quote.status === status) &&
      (!person || quote.createdBy === person) &&
      inDateFilter(quote.createdAt, date) &&
      matchesSearch(q, [`#${quote.number}`, quote.title, quote.customer.name, quote.property?.label, quote.property?.address]),
  );
  const sorted = sortRows(
    filtered,
    (quote) =>
      sort.key === "customer"
        ? quote.customer.name
        : sort.key === "number"
          ? quote.number
          : sort.key === "created"
            ? quote.createdAt
            : sort.key === "total"
              ? quote.total?.toNumber() ?? 0
              : STATUS_ORDER.indexOf(quote.status),
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));

  const count = (value: string) => quotes.filter((quote) => quote.status === value).length;
  const monthAgo = startOfBusinessDay(addCalendarDays(businessDateString(), -30));
  const sent = quotes.filter((quote) => quote.sentAt && quote.sentAt >= monthAgo);
  const won = sent.filter((quote) => quote.status === "converted" || quote.status === "accepted");
  const total = (list: typeof quotes) => list.reduce((sum, quote) => sum + (quote.total?.toNumber() ?? 0), 0);
  const people = [...new Map(quotes.map((quote) => [quote.creator.id, quote.creator.fullName]))];

  return (
    <main>
      <div className="page-header">
        <h1>Quotes</h1>
        {canEdit && (
          <Link href="/quotes/new" className="btn">
          New Quote
        </Link>
        )}
      </div>

      <ListOverview
        items={["draft", "sent", "changes_requested", "accepted"].map((value) => ({
          label: quoteStatusLabel(value),
          count: count(value),
          href: listHref(PATH, {}, { status: value }),
          active: status === value,
        }))}
        stats={[
          {
            title: "Conversion rate",
            note: "Quotes sent in the past 30 days",
            value: sent.length ? `${Math.round((won.length / sent.length) * 100)}%` : "—",
          },
          { title: "Sent", note: "Past 30 days", value: String(sent.length), sub: money(total(sent)) },
          { title: "Won", note: "Of those sent", value: String(won.length), sub: money(total(won)) },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["status", "date", "person", "q"]) ? "Filtered quotes" : "All quotes"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search quotes"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [
              { value: "", label: "All" },
              ...STATUS_ORDER.map((value) => ({ value, label: QUOTE_STATUS_LABELS[value]! })),
            ],
          },
          { name: "date", label: "Date", value: date, options: DATE_FILTERS },
          {
            name: "person",
            label: "Created by",
            value: person,
            options: [{ value: "", label: "All" }, ...people.map(([value, label]) => ({ value, label }))],
          },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{quotes.length === 0 ? "No quotes yet." : "No quotes match."}</p>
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
                <th>Title</th>
                <th>Property</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="created">
                  Created
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="status">
                  Status
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="total" className="num">
                  Total
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((quote) => (
                <tr key={quote.id}>
                  <td className="cell-text">
                    <Link href={`/quotes/${quote.id}`} className="row-link">
                      {quote.customer.name}
                    </Link>
                  </td>
                  <td className="nowrap">#{quote.number}</td>
                  <td className="cell-text">{quote.title ?? "—"}</td>
                  <td className="cell-text">{quote.property?.label ?? quote.property?.address ?? "—"}</td>
                  <td className="nowrap">{formatDate(quote.createdAt)}</td>
                  <td>
                    <span className={statusBadgeClass(quote.status)}>{quoteStatusLabel(quote.status)}</span>
                  </td>
                  <td className="num">{money(quote.total)}</td>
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
