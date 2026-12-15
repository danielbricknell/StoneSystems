import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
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
import { invoiceStatusLabel } from "@/lib/work-status";
import { formatDate } from "@/lib/time";

const PATH = "/invoices";
const STATUS_ORDER = ["overdue", "sent", "draft", "paid", "void"];

export default async function InvoicesPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermissionOrRedirect("view_financials", "/");

  const invoices = await prisma.invoice.findMany({
    orderBy: { createdAt: "desc" },
    include: { job: { include: { customer: true, property: true } } },
  });

  const status = param(searchParams, "status");
  const date = param(searchParams, "date");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["customer", "created", "status", "total"], { key: "status", dir: "asc" });

  const filtered = invoices.filter(
    (invoice) =>
      (!status || invoice.status === status) &&
      inDateFilter(invoice.createdAt, date) &&
      matchesSearch(q, [
        invoice.job.title,
        invoice.job.customer.name,
        invoice.job.property.label,
        invoice.job.property.address,
      ]),
  );
  const sorted = sortRows(
    filtered,
    (invoice) =>
      sort.key === "customer"
        ? invoice.job.customer.name
        : sort.key === "created"
          ? invoice.createdAt
          : sort.key === "total"
            ? invoice.total?.toNumber() ?? 0
            : STATUS_ORDER.indexOf(invoice.status),
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));
  const total = (list: typeof invoices) => list.reduce((sum, invoice) => sum + (invoice.total?.toNumber() ?? 0), 0);
  const issued = invoices.filter(
    (i) => i.status !== "draft" && i.status !== "void" && inDateFilter(i.createdAt, "last30"),
  );

  return (
    <main>
      <div className="page-header">
        <h1>Invoices</h1>
      </div>
      <p className="meta">To create an invoice, open a job and choose Create Invoice.</p>

      <ListOverview
        items={["overdue", "sent", "draft"].map((value) => {
          const list = invoices.filter((invoice) => invoice.status === value);
          return {
            label: invoiceStatusLabel(value),
            count: list.length,
            amount: money(total(list)),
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
                <th>Job</th>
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
              {shown.map((invoice) => (
                <tr key={invoice.id}>
                  <td className="cell-text">
                    <Link href={`/jobs/${invoice.job.id}`} className="row-link">
                      {invoice.job.customer.name}
                    </Link>
                  </td>
                  <td className="cell-text">{invoice.job.title}</td>
                  <td className="nowrap">{formatDate(invoice.createdAt)}</td>
                  <td>
                    <span className={statusBadgeClass(invoice.status)}>{invoiceStatusLabel(invoice.status)}</span>
                  </td>
                  <td className="num">{money(invoice.total)}</td>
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
