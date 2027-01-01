import Link from "next/link";
import { prisma } from "@/lib/prisma";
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
import { formatShortDate } from "@/lib/time";
import { REQUEST_LIST_STATUSES, requestListStatus, requestStatusOf, type RequestListStatus } from "@/lib/work-status";
import { can, pageLevel } from "@/lib/permissions";

const PATH = "/service-requests";
const STATUS_ORDER = REQUEST_LIST_STATUSES.map((s) => s.value);
const OVERVIEW: RequestListStatus[] = ["new", "assessment_completed", "overdue", "unscheduled"];

export default async function ServiceRequestsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await pageLevel("requests", "view");
  const canEdit = await can(session.userId, "requests", "edit");
  const found = await prisma.serviceRequest.findMany({
    orderBy: { receivedAt: "desc" },
    include: { matchedCustomer: true, assessment: true },
  });
  const requests = found.map((request) => ({ ...request, status: requestListStatus(request) }));

  const status = param(searchParams, "status");
  const date = param(searchParams, "date");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["customer", "requested", "status"], { key: "status", dir: "asc" });
  const nameOf = (r: (typeof requests)[number]) => r.matchedCustomer?.name ?? r.customerName;

  const filtered = requests.filter(
    (r) =>
      (!status || r.status === status) &&
      inDateFilter(r.receivedAt, date) &&
      matchesSearch(q, [nameOf(r), r.customerEmail, r.customerPhone, r.propertyAddress, r.title, r.description]),
  );
  const sorted = sortRows(
    filtered,
    (r) => (sort.key === "customer" ? nameOf(r) : sort.key === "requested" ? r.receivedAt : STATUS_ORDER.indexOf(r.status)),
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));

  const recent = requests.filter((r) => inDateFilter(r.receivedAt, "last30"));
  const converted = recent.filter((r) => r.status === "converted").length;

  return (
    <main>
      <div className="page-header">
        <h1>Requests</h1>
        {canEdit && (
          <Link href="/service-requests/new" className="btn">
          New Request
        </Link>
        )}
      </div>

      <ListOverview
        items={OVERVIEW.map((value) => ({
          label: requestStatusOf(value).label,
          count: requests.filter((r) => r.status === value).length,
          href: listHref(PATH, {}, { status: value }),
          active: status === value,
        }))}
        stats={[
          { title: "New requests", note: "Past 30 days", value: String(recent.length) },
          {
            title: "Conversion rate",
            note: "Requests turned into work, past 30 days",
            value: recent.length ? `${Math.round((converted / recent.length) * 100)}%` : "—",
          },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["status", "date", "q"]) ? "Filtered requests" : "All requests"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search requests"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [{ value: "", label: "All" }, ...REQUEST_LIST_STATUSES],
          },
          { name: "date", label: "Date", value: date, options: DATE_FILTERS },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{requests.length === 0 ? "No requests yet." : "No requests match."}</p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="customer">
                  Customer
                </SortHeader>
                <th>Details</th>
                <th>Property</th>
                <th>Contact</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="requested">
                  Requested
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="status">
                  Status
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((request) => (
                <tr key={request.id}>
                  <td>
                    <Link href={`/service-requests/${request.id}`} className="row-link">
                      {nameOf(request) ?? "No name"}
                    </Link>
                  </td>
                  <td className="cell-text">
                    {request.title && <div>{request.title}</div>}
                    <span className={`clamp-2${request.title ? " row-sub" : ""}`}>
                      {request.description ?? (request.title ? "" : "—")}
                    </span>
                  </td>
                  <td className="cell-text">{request.propertyAddress ?? "—"}</td>
                  <td>
                    {request.customerPhone ?? (request.customerEmail ? "" : "—")}
                    {request.customerEmail && <div className="row-sub">{request.customerEmail}</div>}
                  </td>
                  <td className="nowrap">{formatShortDate(request.receivedAt)}</td>
                  <td>
                    <span className={requestStatusOf(request.status).badge}>{requestStatusOf(request.status).label}</span>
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
