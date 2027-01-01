import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ListOverview, ShowMore, SortHeader, isFiltered } from "@/components/ListParts";
import { PAGE_SIZE, matchesSearch, param, rowsToShow, sortFrom, sortRows, type SearchParams } from "@/lib/list-params";
import { CUSTOMER_STATUSES, customerStatus } from "@/lib/work-status";
import { addCalendarDays, businessDateString, formatShortDate, formatTime, startOfBusinessDay } from "@/lib/time";
import { can, pageLevel } from "@/lib/permissions";

const PATH = "/customers";

export default async function CustomersPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await pageLevel("customers", "view");
  const canEdit = await can(session.userId, "customers", "edit");
  const customers = await prisma.customer.findMany({
    include: {
      properties: { select: { label: true, address: true } },
      contacts: { select: { name: true, email: true, phone: true, isPrimary: true } },
      jobs: { select: { updatedAt: true } },
      quotes: { select: { updatedAt: true } },
      serviceRequests: { select: { updatedAt: true } },
    },
  });

  const today = businessDateString();
  const rows = customers.map((customer) => {
    const activity = [customer, ...customer.jobs, ...customer.quotes, ...customer.serviceRequests].map((r) =>
      r.updatedAt.getTime(),
    );
    const addresses = customer.properties.map((p) => p.address ?? p.label).filter(Boolean) as string[];
    return {
      customer,
      status: customerStatus(customer, customer.jobs.length),
      lastActivity: new Date(Math.max(...activity)),
      address:
        customer.properties.length > 1
          ? `${customer.properties.length} properties`
          : addresses[0] ?? customer.billingAddress ?? "—",
      contact: customer.contacts.find((c) => c.isPrimary)?.name ?? customer.contacts[0]?.name ?? null,
    };
  });

  const status = param(searchParams, "status");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["name", "activity"], { key: "activity", dir: "desc" });
  const filtered = rows.filter(
    (row) =>
      (status ? row.status === status : row.status !== "archived") &&
      matchesSearch(q, [
        row.customer.name,
        row.customer.phone,
        row.customer.email,
        row.customer.billingAddress,
        ...row.customer.properties.flatMap((p) => [p.label, p.address]),
        ...row.customer.contacts.flatMap((c) => [c.name, c.email, c.phone]),
      ]),
  );
  const sorted = sortRows(filtered, (row) => (sort.key === "name" ? row.customer.name : row.lastActivity), sort.dir);
  const shown = sorted.slice(0, rowsToShow(searchParams));

  const monthAgo = startOfBusinessDay(addCalendarDays(today, -30));
  const yearStart = startOfBusinessDay(`${today.slice(0, 4)}-01-01`);
  const addedSince = (from: Date, kind: "lead" | "active") =>
    rows.filter((r) => r.customer.createdAt >= from && r.status === kind).length;

  return (
    <main>
      <div className="page-header">
        <h1>Customers</h1>
        {canEdit && (
          <Link href="/customers/new" className="btn">
          New Customer
        </Link>
        )}
      </div>

      <ListOverview
        stats={[
          { title: "New leads", note: "Past 30 days", value: String(addedSince(monthAgo, "lead")) },
          { title: "New customers", note: "Past 30 days", value: String(addedSince(monthAgo, "active")) },
          { title: "Total new customers", note: "Year to date", value: String(addedSince(yearStart, "active")) },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["status", "q"]) ? "Filtered customers" : "All customers"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search customers"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [
              { value: "", label: "Leads and Active" },
              { value: "lead", label: "Leads" },
              { value: "active", label: "Active" },
              { value: "archived", label: "Archived" },
            ],
          },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">
          {rows.length === 0 ? "No customers yet. Add your first one to get started." : "No customers match."}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="name">
                  Name
                </SortHeader>
                <th>Address</th>
                <th>Phone</th>
                <th>Status</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="activity">
                  Last activity
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ customer, ...row }) => (
                <tr key={customer.id}>
                  <td>
                    <Link href={`/customers/${customer.id}`} className="row-link">
                      {customer.name}
                    </Link>
                    {row.contact && row.contact !== customer.name && <div className="row-sub">{row.contact}</div>}
                  </td>
                  <td className="cell-text">{row.address}</td>
                  <td className="nowrap">{customer.phone ?? "—"}</td>
                  <td>
                    <span className={CUSTOMER_STATUSES[row.status].badge}>{CUSTOMER_STATUSES[row.status].label}</span>
                  </td>
                  <td className="nowrap">
                    {businessDateString(row.lastActivity) === today
                      ? formatTime(row.lastActivity)
                      : formatShortDate(row.lastActivity)}
                  </td>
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
