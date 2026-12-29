import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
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
import { formatCalendarDate, startOfBusinessDay } from "@/lib/time";
import { toNumber } from "@/lib/totals";

const PATH = "/expenses";

// Money spent, after Jobber's Expenses page. People who may see the figures
// see everyone's; others see what they entered.
export default async function ExpensesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireSession();
  const seesAll = await hasPermission(session.userId, "view_financials");
  const expenses = await prisma.expense.findMany({
    where: seesAll ? {} : { enteredBy: session.userId },
    orderBy: [{ spentOn: "desc" }, { createdAt: "desc" }],
    include: {
      job: { include: { customer: true } },
      vendor: { select: { name: true } },
      enterer: { select: { fullName: true } },
      reimburseTo: { select: { fullName: true } },
    },
  });

  const status = param(searchParams, "status");
  const person = param(searchParams, "person");
  const vendor = param(searchParams, "vendor");
  const date = param(searchParams, "date");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["item", "date", "job", "person", "amount"], { key: "date", dir: "desc" });
  const within = (expense: (typeof expenses)[number], filter: string) =>
    inDateFilter(startOfBusinessDay(expense.spentOn), filter);
  const hasStatus = (expense: (typeof expenses)[number], value: string) =>
    value === "reviewed"
      ? expense.reviewedAt !== null
      : value === "new"
        ? expense.reviewedAt === null
        : value === "reimburse"
          ? expense.reimburseToId !== null
          : true;

  const filtered = expenses.filter(
    (expense) =>
      hasStatus(expense, status) &&
      (!person || expense.enteredBy === person) &&
      (!vendor || expense.vendorId === vendor) &&
      within(expense, date) &&
      matchesSearch(q, [expense.name, expense.description, expense.vendor?.name, expense.job?.title, expense.job?.customer.name]),
  );
  const sorted = sortRows(
    filtered,
    (expense) =>
      sort.key === "item"
        ? expense.name
        : sort.key === "job"
          ? expense.job?.title
          : sort.key === "person"
            ? expense.enterer.fullName
            : sort.key === "amount"
              ? expense.amount.toNumber()
              : expense.spentOn,
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));
  const total = (list: typeof expenses) => money(list.reduce((sum, expense) => sum + toNumber(expense.amount), 0));
  const people = [...new Map(expenses.map((expense) => [expense.enteredBy, expense.enterer.fullName]))];

  const vendors = [
    ...new Map(expenses.flatMap((expense) => (expense.vendorId ? [[expense.vendorId, expense.vendor!.name] as const] : []))),
  ].sort((a, b) => a[1].localeCompare(b[1], "en-US"));

  return (
    <main>
      <div className="page-header">
        <h1>Expenses</h1>
        <Link href="/expenses/new" className="btn">
          New Expense
        </Link>
      </div>

      <ListOverview
        items={[
          { label: "Not reviewed", value: "new" },
          { label: "To reimburse", value: "reimburse" },
        ].map((item) => {
          const list = expenses.filter((expense) => hasStatus(expense, item.value));
          return {
            label: item.label,
            count: list.length,
            amount: total(list),
            href: listHref(PATH, {}, { status: item.value }),
            active: status === item.value,
          };
        })}
        stats={[
          {
            title: "Spent this month",
            note: "By expense date",
            value: total(expenses.filter((expense) => within(expense, "month"))),
          },
          {
            title: "Spent recently",
            note: "Past 30 days",
            value: total(expenses.filter((expense) => within(expense, "last30"))),
          },
        ]}
      />

      <ListHeading
        title={isFiltered(searchParams, ["status", "person", "vendor", "date", "q"]) ? "Filtered expenses" : "All expenses"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search expenses"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [
              { value: "", label: "All" },
              { value: "new", label: "Not reviewed" },
              { value: "reviewed", label: "Reviewed" },
              { value: "reimburse", label: "To reimburse" },
            ],
          },
          { name: "date", label: "Date", value: date, options: DATE_FILTERS },
          ...(vendors.length > 0
            ? [
                {
                  name: "vendor",
                  label: "Vendor",
                  value: vendor,
                  options: [{ value: "", label: "All" }, ...vendors.map(([value, label]) => ({ value, label }))],
                },
              ]
            : []),
          ...(seesAll
            ? [
                {
                  name: "person",
                  label: "Entered by",
                  value: person,
                  options: [{ value: "", label: "All" }, ...people.map(([value, label]) => ({ value, label }))],
                },
              ]
            : []),
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{expenses.length === 0 ? "No expenses yet." : "No expenses match."}</p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="item">
                  Item
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="date">
                  Date
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="job">
                  Job
                </SortHeader>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="person">
                  Entered by
                </SortHeader>
                <th>Receipt</th>
                <th>Status</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="amount" className="num">
                  Total
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((expense) => (
                <tr key={expense.id}>
                  <td className="cell-text">
                    <Link href={`/expenses/${expense.id}`} className="row-link">
                      {expense.name}
                    </Link>
                    {expense.vendor && <div className="row-sub">{expense.vendor.name}</div>}
                    {expense.reimburseTo && <div className="row-sub">Reimburse to {expense.reimburseTo.fullName}</div>}
                  </td>
                  <td className="nowrap">{formatCalendarDate(expense.spentOn, { dateStyle: "medium" })}</td>
                  <td className="cell-text">
                    {expense.job ? (
                      <>
                        #{expense.job.number} {expense.job.title}
                        <div className="row-sub">{expense.job.customer.name}</div>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{expense.enterer.fullName}</td>
                  <td>{expense.receiptUrl ? "Yes" : "—"}</td>
                  <td>
                    <span className={expense.reviewedAt ? "badge badge-success" : "badge badge-warning"}>
                      {expense.reviewedAt ? "Reviewed" : "Not reviewed"}
                    </span>
                  </td>
                  <td className="num">{money(expense.amount)}</td>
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
