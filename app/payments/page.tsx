import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { money } from "@/lib/money";
import { invoiceBalance, invoiceDisplayStatus } from "@/lib/invoices";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ListOverview, ShowMore, SortHeader, isFiltered } from "@/components/ListParts";
import {
  PAGE_SIZE,
  matchesSearch,
  param,
  rowsToShow,
  sortFrom,
  sortRows,
  type SearchParams,
} from "@/lib/list-params";
import { DATE_FILTERS, inDateFilter } from "@/lib/date-filter";
import { formatCalendarDate, startOfBusinessDay } from "@/lib/time";
import { toNumber } from "@/lib/totals";

const PATH = "/payments";

// Every payment received, after Jobber's Payments page. Payments are recorded
// on the invoice.
export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermissionOrRedirect("view_financials", "/");
  const [payments, unpaid] = await Promise.all([
    prisma.payment.findMany({
      orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
      include: { invoice: { include: { job: { include: { customer: true } } } } },
    }),
    prisma.invoice.findMany({ where: { status: { in: ["sent", "overdue"] } }, include: { payments: true } }),
  ]);

  const method = param(searchParams, "method");
  const date = param(searchParams, "date");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["customer", "date", "method", "amount"], { key: "date", dir: "desc" });
  const within = (payment: (typeof payments)[number], filter: string) =>
    inDateFilter(startOfBusinessDay(payment.paidOn), filter);

  const filtered = payments.filter(
    (payment) =>
      (!method || payment.method === method) &&
      within(payment, date) &&
      matchesSearch(q, [
        payment.invoice.job.customer.name,
        `#${payment.invoice.number}`,
        payment.invoice.subject,
        payment.reference,
        payment.notes,
      ]),
  );
  const sorted = sortRows(
    filtered,
    (payment) =>
      sort.key === "customer"
        ? payment.invoice.job.customer.name
        : sort.key === "method"
          ? payment.method
          : sort.key === "amount"
            ? payment.amount.toNumber()
            : payment.paidOn,
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));
  const total = (list: typeof payments) => list.reduce((sum, payment) => sum + toNumber(payment.amount), 0);
  const recent = payments.filter((payment) => within(payment, "last30"));
  const month = payments.filter((payment) => within(payment, "month"));
  const late = unpaid.filter((invoice) => invoiceDisplayStatus(invoice) === "overdue");
  const owed = (list: typeof unpaid) => money(list.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0));
  const methods = Array.from(new Set(payments.map((payment) => payment.method))).sort();

  return (
    <main>
      <div className="page-header">
        <h1>Payments</h1>
      </div>
      <p className="meta">To record a payment, open the invoice and choose Record Payment.</p>

      <ListOverview
        items={[
          {
            label: "Awaiting payment",
            count: unpaid.length - late.length,
            amount: owed(unpaid.filter((invoice) => !late.includes(invoice))),
            href: "/invoices?status=sent",
          },
          { label: "Past due", count: late.length, amount: owed(late), href: "/invoices?status=overdue" },
        ]}
        stats={[
          { title: "Received this month", note: "By payment date", value: money(total(month)) },
          { title: "Received recently", note: "Past 30 days", value: money(total(recent)) },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["method", "date", "q"]) ? "Filtered payments" : "All payments"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search payments"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "method",
            label: "Method",
            value: method,
            options: [{ value: "", label: "All" }, ...methods.map((value) => ({ value, label: value }))],
          },
          { name: "date", label: "Date", value: date, options: DATE_FILTERS },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{payments.length === 0 ? "No payments yet." : "No payments match."}</p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="customer">
                  Customer
                </SortHeader>
                <th>Invoice</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="date">
                  Date
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="method">
                  Method
                </SortHeader>
                <th>Reference</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="amount" className="num">
                  Amount
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((payment) => (
                <tr key={payment.id}>
                  <td className="cell-text">
                    <Link href={`/invoices/${payment.invoiceId}#payments`} className="row-link">
                      {payment.invoice.job.customer.name}
                    </Link>
                  </td>
                  <td className="cell-text">
                    #{payment.invoice.number} {payment.invoice.subject}
                  </td>
                  <td className="nowrap">{formatCalendarDate(payment.paidOn, { dateStyle: "medium" })}</td>
                  <td>{payment.method}</td>
                  <td className="cell-text">{payment.reference ?? "—"}</td>
                  <td className="num">{money(payment.amount)}</td>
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
