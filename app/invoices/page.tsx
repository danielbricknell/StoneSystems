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
import { invoiceBalance, invoiceDisplayStatus, invoiceTitle } from "@/lib/invoices";
import { invoiceStatusLabel } from "@/lib/work-status";
import { formatCalendarDate, startOfBusinessDay } from "@/lib/time";
import { countCustomersToReview } from "@/lib/qbo-invoices";
import { can, getAccess, pageLevel } from "@/lib/permissions";

const PATH = "/invoices";
const STATUS_ORDER = ["overdue", "sent", "draft", "paid", "bad_debt", "void"];

export default async function InvoicesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await pageLevel("invoices", "view");
  const { admin } = await getAccess(session.userId);
  const canEdit = await can(session.userId, "invoices", "edit");

  const [stored, toReview] = await Promise.all([
    prisma.invoice.findMany({
      orderBy: { createdAt: "desc" },
      include: { payments: true, customer: true, property: true, jobs: { orderBy: { number: "asc" } } },
    }),
    countCustomersToReview(),
  ]);
  const invoices = stored.map((invoice) => ({
    ...invoice,
    status: invoiceDisplayStatus(invoice),
    balance: invoiceBalance(invoice),
    // A draft isn't issued yet, so it's dated by when it was made.
    date: invoice.issueDate ? startOfBusinessDay(invoice.issueDate) : invoice.createdAt,
  }));

  const status = param(searchParams, "status");
  const date = param(searchParams, "date");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["customer", "number", "due", "status", "total", "balance"], { key: "status", dir: "asc" });

  const filtered = invoices.filter(
    (invoice) =>
      (!status || invoice.status === status) &&
      inDateFilter(invoice.date, date) &&
      matchesSearch(q, [
        `#${invoice.number}`,
        invoice.subject,
        ...invoice.jobs.map((job) => job.title),
        invoice.customer.name,
        invoice.property?.label,
        invoice.property?.address,
      ]),
  );
  const sorted = sortRows(
    filtered,
    (invoice) =>
      sort.key === "customer"
        ? invoice.customer.name
        : sort.key === "number"
          ? invoice.number
          : sort.key === "due"
            ? invoice.dueDate
            : sort.key === "total"
              ? invoice.total?.toNumber() ?? 0
              : sort.key === "balance"
                ? invoice.balance
                : STATUS_ORDER.indexOf(invoice.status),
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));
  const owed = (list: typeof invoices) => list.reduce((sum, invoice) => sum + invoice.balance, 0);
  const total = (list: typeof invoices) => list.reduce((sum, invoice) => sum + (invoice.total?.toNumber() ?? 0), 0);
  const issued = invoices.filter(
    (i) => i.status !== "draft" && i.status !== "void" && inDateFilter(i.date, "last30"),
  );

  return (
    <main>
      <div className="page-header">
        <h1>Invoices</h1>
        {canEdit && (
          <Link href="/invoices/new" className="btn">
          New Invoice
        </Link>
        )}
      </div>
      {toReview > 0 && (
        <p className="notice notice-warning">
          {toReview === 1 ? "1 customer is" : `${toReview} customers are`} waiting for review before their invoices
          go to QuickBooks. {admin && <Link href="/invoices/quickbooks-review">Review now</Link>}
        </p>
      )}

      <ListOverview
        items={["overdue", "sent", "draft"].map((value) => {
          const list = invoices.filter((invoice) => invoice.status === value);
          return {
            label: invoiceStatusLabel(value),
            count: list.length,
            amount: money(owed(list)),
            href: listHref(PATH, {}, { status: value }),
            active: status === value,
          };
        })}
        stats={[
          { title: "Issued", note: "Past 30 days", value: String(issued.length), sub: money(total(issued)) },
          {
            title: "Average invoice",
            note: "Past 30 days",
            value: issued.length ? money(total(issued) / issued.length) : "—",
          },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["status", "date", "q"]) ? "Filtered invoices" : "All invoices"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search invoices"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [
              { value: "", label: "All" },
              ...STATUS_ORDER.map((value) => ({ value, label: invoiceStatusLabel(value) })),
            ],
          },
          { name: "date", label: "Date", value: date, options: DATE_FILTERS },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{invoices.length === 0 ? "No invoices yet." : "No invoices match."}</p>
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
                <th>Subject</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="due">
                  Due date
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="status">
                  Status
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="total" className="num">
                  Total
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="balance" className="num">
                  Balance
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((invoice) => (
                <tr key={invoice.id}>
                  <td className="cell-text">
                    <Link href={`/invoices/${invoice.id}`} className="row-link">
                      {invoice.customer.name}
                    </Link>
                  </td>
                  <td className="nowrap">#{invoice.number}</td>
                  <td className="cell-text">{invoiceTitle(invoice)}</td>
                  <td className="nowrap">
                    {invoice.dueDate ? formatCalendarDate(invoice.dueDate, { dateStyle: "medium" }) : "—"}
                  </td>
                  <td>
                    <span className={statusBadgeClass(invoice.status)}>{invoiceStatusLabel(invoice.status)}</span>
                  </td>
                  <td className="num">{money(invoice.total)}</td>
                  <td className="num">{money(invoice.balance)}</td>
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
