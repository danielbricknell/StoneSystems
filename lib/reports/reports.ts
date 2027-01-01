// Jobber's reports: what's in each one. The page and the CSV download both use
// what's returned here, so they always show the same rows. Server-only.

import { prisma } from "../prisma";
import { workedMinutes } from "../hours";
import {
  invoiceBalance,
  invoiceDisplayStatus,
  invoiceIsOwed,
  invoicePaid,
  invoiceTitle,
} from "../invoices";
import { storedBilling } from "../recurring-billing";
import { getSetting } from "../settings";
import { businessDateString, calendarDaysBetween, formatTime } from "../time";
import { allows, isOn, type Access } from "../permission-rules";
import { WITH_WORK, workTitle } from "../time-work";
import { toNumber, totalsFor, formatRate } from "../totals";
import { hasDate } from "../visits";
import { invoiceStatusLabel } from "../work-status";
import {
  AGE_GROUPS,
  DUE_GROUPS,
  ageGroup,
  dueGroup,
  perHour,
  shareRevenue,
  taxOf,
  taxOfPayments,
  type TaxSplit,
} from "./figures";
import { daysIn, inRange, instantsIn, type Range } from "./ranges";

export type Cell = string | number | null;
/** "date" is an Eastern "YYYY-MM-DD"; "minutes" (1:30) and "hours" (1.50) are both minutes worked. */
export type Kind = "text" | "date" | "money" | "count" | "minutes" | "hours" | "perHour" | "lateBy";
export type Column = {
  key: string;
  label: string;
  kind?: Kind;
};
export type Row = { id: string; href?: string; cells: Record<string, Cell> };
/** Clicking one with a `filter` chooses that in the first of the report's choices. */
export type Card = { label: string; value: number; kind: Kind; count?: number; filter?: string };
export type Table = { title?: string; note?: string; rows: Row[]; totals?: Record<string, number>; totalLabel?: string };
export type Result = { columns: Column[]; cards: Card[]; overview?: { title: string; lines: Card[] }; tables: Table[] };
export type Choice = { name: string; label: string; options: { value: string; label: string }[] };
type Input = { range: Range; chosen: Record<string, string> };

export type Report = {
  slug: string;
  title: string;
  about: string;
  /** What the date range goes by; none when the report is about now. */
  dates?: string;
  /** More filters. The first option of each is what's shown when nothing is chosen. */
  choices: Choice[];
  /** The column it's sorted by at first. */
  sort: { key: string; dir: "asc" | "desc" };
  load: (input: Input) => Promise<Result>;
};

const round = (n: number) => Math.round(n * 100) / 100;
const sum = <T>(list: T[], value: (item: T) => number) => round(list.reduce((total, item) => total + value(item), 0));
const sumCells = (rows: Row[], ...keys: string[]) =>
  Object.fromEntries(keys.map((key) => [key, sum(rows, (row) => Number(row.cells[key] ?? 0))]));

const INVOICE = {
  payments: true,
  customer: true,
  jobs: { orderBy: { number: "asc" as const }, select: { number: true, title: true } },
  lineItems: { select: { lineTotal: true, taxable: true } },
};

const invoicesWhere = (where: NonNullable<Parameters<typeof prisma.invoice.findMany>[0]>["where"]) =>
  prisma.invoice.findMany({ where, include: INVOICE, orderBy: { number: "asc" } });
type Invoice = Awaited<ReturnType<typeof invoicesWhere>>[number];

const jobNumbers = (invoice: Invoice) => invoice.jobs.map((job) => `#${job.number}`).join(", ") || null;
const madeOn = (invoice: Invoice) => invoice.issueDate ?? businessDateString(invoice.createdAt);

const invoiceRow = (invoice: Invoice, more: Record<string, Cell> = {}): Row => ({
  id: invoice.id,
  href: `/invoices/${invoice.id}`,
  cells: {
    customer: invoice.customer.name,
    number: invoice.number,
    subject: invoiceTitle(invoice),
    created: businessDateString(invoice.createdAt),
    issued: invoice.issueDate,
    due: invoice.dueDate,
    total: toNumber(invoice.total),
    balance: invoiceBalance(invoice),
    email: invoice.customer.email,
    phone: invoice.customer.phone,
    ...more,
  },
});

const column = (key: string, label: string, kind?: Kind): Column => ({ key, label, kind });
const CUSTOMER = column("customer", "Customer");
const NUMBER = column("number", "Invoice #");
const TOTAL = column("total", "Total", "money");
const BALANCE = column("balance", "Balance", "money");
const DUE = column("due", "Due date", "date");
const ISSUED = column("issued", "Issued date", "date");
const EMAIL = column("email", "Email");
const PHONE = column("phone", "Phone");

// ---- Financial reports -----------------------------------------------------------

/** A card for each group of invoices, which filters the list, and one for them all. */
function grouped(
  groups: readonly { value: string; label: string }[],
  rows: (Row & { group: string })[],
  choice: string | undefined,
  all: string,
) {
  const card = (label: string, list: Row[], filter?: string): Card => ({
    label,
    value: sum(list, (row) => Number(row.cells.balance)),
    kind: "money",
    count: list.length,
    filter,
  });
  const shown = rows.filter((row) => !choice || row.group === choice);
  return {
    cards: [...groups.map(({ value, label }) => card(label, rows.filter((row) => row.group === value), value)), card(all, rows)],
    tables: [{ rows: shown, totals: sumCells(shown, "total", "balance") }],
  };
}

const allAnd = (options: readonly { value: string; label: string }[]) => [{ value: "", label: "All" }, ...options];

const projectedIncome: Report = {
  slug: "projected-income",
  title: "Projected income",
  about: "Projected income from invoices awaiting payment",
  choices: [{ name: "due", label: "Due", options: allAnd(DUE_GROUPS) }],
  sort: { key: "due", dir: "asc" },
  async load({ chosen }) {
    const today = businessDateString();
    const rows = (await invoicesWhere({ status: { in: ["sent", "overdue"] } })).map((invoice) => ({
      ...invoiceRow(invoice),
      group: dueGroup(invoice.dueDate ?? madeOn(invoice), today),
    }));
    return {
      columns: [CUSTOMER, NUMBER, TOTAL, BALANCE, DUE, ISSUED, PHONE],
      ...grouped(DUE_GROUPS, rows, chosen.due, "Outstanding invoices"),
    };
  },
};

const agedReceivables: Report = {
  slug: "aged-receivables",
  title: "Aged receivables",
  about: "Invoices that are late by 30, 60, and 90+ days",
  choices: [{ name: "late", label: "Late", options: allAnd(AGE_GROUPS) }],
  sort: { key: "due", dir: "asc" },
  async load({ chosen }) {
    const today = businessDateString();
    const late = (await invoicesWhere({ status: { in: ["sent", "overdue"] } })).filter(
      (invoice) => invoiceDisplayStatus(invoice, today) === "overdue",
    );
    const rows = late.map((invoice) => {
      const days = calendarDaysBetween(invoice.dueDate ?? madeOn(invoice), today);
      return { ...invoiceRow(invoice, { days }), group: ageGroup(days) };
    });
    return {
      columns: [CUSTOMER, TOTAL, BALANCE, DUE, ISSUED, NUMBER, column("days", "Late by", "lateBy"), EMAIL, PHONE],
      ...grouped(AGE_GROUPS, rows, chosen.late, "Late invoices"),
    };
  },
};

const badDebt: Report = {
  slug: "bad-debt",
  title: "Bad debt",
  about: "All invoices marked as bad debt",
  choices: [],
  sort: { key: "issued", dir: "desc" },
  async load() {
    const rows = (await invoicesWhere({ status: "bad_debt" })).map((invoice) => {
      const paid = invoicePaid(invoice);
      return invoiceRow(invoice, { paid, writtenOff: round(toNumber(invoice.total) - paid) });
    });
    const totals = sumCells(rows, "total", "paid", "writtenOff");
    return {
      columns: [
        CUSTOMER,
        NUMBER,
        column("created", "Created date", "date"),
        ISSUED,
        column("subject", "Subject"),
        TOTAL,
        column("paid", "Paid", "money"),
        column("writtenOff", "Bad debt", "money"),
        EMAIL,
      ],
      cards: [{ label: "Bad debt", value: totals.writtenOff!, kind: "money", count: rows.length }],
      tables: [{ rows, totals }],
    };
  },
};

const INVOICE_STATUSES = ["draft", "sent", "overdue", "paid", "bad_debt"];

const invoices: Report = {
  slug: "invoices",
  title: "Invoices",
  about: "Invoices report with additional customer data",
  dates: "Date",
  choices: [
    {
      name: "status",
      label: "Status",
      options: [
        { value: "", label: "All but voided" },
        ...[...INVOICE_STATUSES, "void"].map((value) => ({ value, label: invoiceStatusLabel(value) })),
      ],
    },
    {
      name: "by",
      label: "By",
      options: [
        { value: "", label: "Created date" },
        { value: "issued", label: "Issued date" },
        { value: "due", label: "Due date" },
      ],
    },
  ],
  sort: { key: "number", dir: "desc" },
  async load({ range, chosen }) {
    const everything = range.from === null && range.to === null;
    const all = (await invoicesWhere({})).map((invoice) => ({ invoice, status: invoiceDisplayStatus(invoice) }));
    const list = all.filter(({ invoice }) => {
      const day =
        chosen.by === "issued" ? invoice.issueDate : chosen.by === "due" ? invoice.dueDate : businessDateString(invoice.createdAt);
      return day ? inRange(day, range) : everything;
    });
    const rows = list
      .filter(({ status }) => (chosen.status ? status === chosen.status : status !== "void"))
      .map(({ invoice, status }) => {
        const { subtotal, discount, tax } = totalsFor(invoice.lineItems, invoice);
        return invoiceRow(invoice, {
          jobs: jobNumbers(invoice),
          status: invoiceStatusLabel(status),
          preTax: round(subtotal - discount),
          rate: invoice.taxName ? `${invoice.taxName} (${formatRate(invoice.taxRate)})` : null,
          discount,
          tax,
        });
      });
    const money = (some: typeof list) => sum(some, ({ invoice }) => toNumber(invoice.total));
    const counted = list.filter(({ status }) => status !== "void");
    const issued = all.filter(
      ({ invoice, status }) => status !== "draft" && status !== "void" && inRange(madeOn(invoice), range),
    );
    return {
      columns: [
        NUMBER,
        CUSTOMER,
        column("subject", "Subject"),
        column("created", "Created date", "date"),
        ISSUED,
        DUE,
        column("jobs", "Job #s"),
        column("status", "Status"),
        column("preTax", "Pre-tax total", "money"),
        TOTAL,
        BALANCE,
        column("rate", "Tax"),
        column("discount", "Discount", "money"),
        column("tax", "Tax amount", "money"),
        EMAIL,
        PHONE,
      ],
      cards: [
        { label: "Invoices issued", value: money(issued), kind: "money", count: issued.length },
        { label: "Payments collected", value: sum(counted, ({ invoice }) => invoicePaid(invoice)), kind: "money" },
      ],
      overview: {
        title: "Status overview",
        lines: [
          ...INVOICE_STATUSES.map((value): Card => {
            const some = list.filter(({ status }) => status === value);
            return { label: invoiceStatusLabel(value), value: money(some), kind: "money", count: some.length, filter: value };
          }),
          { label: "Total", value: money(counted), kind: "money", count: counted.length },
        ],
      },
      tables: [{ rows, totals: sumCells(rows, "preTax", "total", "balance", "discount", "tax") }],
    };
  },
};

const transactions: Report = {
  slug: "transactions",
  title: "Transaction list",
  about: "All transactions from invoices and payments",
  dates: "Date",
  choices: [
    {
      name: "type",
      label: "Type",
      options: allAnd([
        { value: "paid", label: "Paid" },
        { value: "refunded", label: "Refunded" },
        { value: "invoiced", label: "Invoiced" },
      ]),
    },
  ],
  sort: { key: "date", dir: "desc" },
  async load({ range, chosen }) {
    // As in Jobber an invoice adds to what's owed and a payment takes off it.
    const rows = (await invoicesWhere({ status: { not: "void" } })).flatMap((invoice) => {
      const about = { customer: invoice.customer.name, number: invoice.number, jobs: jobNumbers(invoice) };
      const { tax } = taxOf(invoice);
      const total = toNumber(invoice.total);
      const issued =
        invoice.status === "draft"
          ? []
          : [
              {
                id: invoice.id,
                href: `/invoices/${invoice.id}`,
                group: "invoiced",
                cells: { ...about, date: madeOn(invoice), type: "Invoice", total, reference: null, method: null, preTax: round(total - tax) },
              },
            ];
      const payments = taxOfPayments(invoice).map((part) => {
        const { method, reference } = invoice.payments.find((payment) => payment.id === part.id)!;
        return {
          id: part.id!,
          href: `/invoices/${invoice.id}#payments`,
          group: part.amount < 0 ? "refunded" : "paid",
          cells: {
            ...about,
            date: part.paidOn,
            type: part.amount < 0 ? "Refund" : "Payment",
            total: -part.amount,
            reference,
            method,
            preTax: round(part.tax - part.amount),
          },
        };
      });
      return [...issued, ...payments].filter((row) => inRange(row.cells.date, range));
    });
    const card = (label: string, filter?: string): Card => {
      const list = rows.filter((row) => !filter || row.group === filter);
      return { label, value: sum(list, (row) => row.cells.total), kind: "money", count: list.length, filter };
    };
    const shown = rows.filter((row) => !chosen.type || row.group === chosen.type);
    return {
      columns: [
        CUSTOMER,
        column("date", "Date", "date"),
        column("type", "Type"),
        NUMBER,
        TOTAL,
        column("reference", "Reference"),
        column("method", "Method"),
        column("jobs", "Job #"),
        column("preTax", "Total before tax", "money"),
      ],
      cards: [card("Paid", "paid"), card("Refunded", "refunded"), card("Invoiced", "invoiced"), card("Balance")],
      tables: [{ rows: shown, totals: sumCells(shown, "total", "preTax") }],
    };
  },
};

const taxation: Report = {
  slug: "taxation",
  title: "Taxation",
  about: "Tax totals, total awaiting collection, and total by tax rate",
  dates: "Date",
  choices: [
    {
      name: "basis",
      label: "Report",
      options: [
        { value: "", label: "Accrual (invoices issued)" },
        { value: "cash", label: "Cash (payments collected)" },
      ],
    },
  ],
  sort: { key: "rate", dir: "asc" },
  async load({ range, chosen }) {
    const cash = chosen.basis === "cash";
    const all = await invoicesWhere({ status: { notIn: cash ? ["void"] : ["draft", "void"] } });
    type Part = TaxSplit & { invoice: Invoice };
    const columns = [column("rate", "Tax name"), column("taxable", "Taxable", "money"), column("tax", "Tax", "money")];

    const table = (parts: Part[], title?: string): Table => {
      const groups = new Map<string, { taxable: number; tax: number }>();
      for (const { invoice, taxable, tax } of parts) {
        if (!taxable && !tax) continue;
        const rate = invoice.taxName ? `${invoice.taxName} (${formatRate(invoice.taxRate)})` : "Tax without a name";
        const group = groups.get(rate) ?? { taxable: 0, tax: 0 };
        groups.set(rate, { taxable: round(group.taxable + taxable), tax: round(group.tax + tax) });
      }
      const rows: Row[] = [...groups].map(([rate, cells]) => ({ id: rate, cells: { rate, ...cells } }));
      const totals = sumCells(rows, "taxable", "tax");
      rows.push({ id: "non-taxable", cells: { rate: "Non-taxable", taxable: sum(parts, (part) => part.nonTaxable), tax: null } });
      return { title, rows, totals, totalLabel: "Total taxable" };
    };
    const amount = (parts: Part[]) => sum(parts, (part) => part.taxable + part.tax + part.nonTaxable);
    const taxIn = (parts: Part[]) => sum(parts, (part) => part.tax);

    if (cash) {
      const parts = all.flatMap((invoice) =>
        taxOfPayments(invoice)
          .filter((part) => inRange(part.paidOn, range))
          .map((part) => ({ ...part, invoice })),
      );
      return {
        columns,
        cards: [
          { label: "Total collected", value: amount(parts), kind: "money" },
          { label: "Tax collected", value: taxIn(parts), kind: "money" },
        ],
        tables: [table(parts)],
      };
    }

    const parts = all.filter((invoice) => inRange(madeOn(invoice), range)).map((invoice) => ({ invoice, ...taxOf(invoice) }));
    const debts = parts.filter(({ invoice }) => invoice.status === "bad_debt");
    const good = parts.filter(({ invoice }) => invoice.status !== "bad_debt");
    // The tax in what's still owed: a payment pays every part of an invoice alike.
    const awaiting = sum(good.filter(({ invoice }) => invoiceIsOwed(invoice)), ({ invoice, tax }) =>
      round(tax - sum(taxOfPayments(invoice), (part) => part.tax)),
    );
    return {
      columns,
      cards: [
        { label: "Total invoiced", value: amount(good), kind: "money" },
        { label: "Tax invoiced", value: taxIn(good), kind: "money" },
        { label: "Tax awaiting collection", value: awaiting, kind: "money" },
        { label: "Bad debt", value: amount(debts), kind: "money" },
      ],
      tables: debts.length ? [table(good), table(debts, "Bad debt")] : [table(good)],
    };
  },
};

const customerBalances: Report = {
  slug: "customer-balances",
  title: "Customer balance summary",
  about: "Full list of customer account balances",
  choices: [
    {
      name: "show",
      label: "Show",
      options: allAnd([
        { value: "owing", label: "Outstanding" },
        { value: "credit", label: "Credit" },
      ]),
    },
  ],
  sort: { key: "balance", dir: "desc" },
  async load({ chosen }) {
    const customers = await prisma.customer.findMany({ include: { invoices: { include: { payments: true } } } });
    const all: Row[] = customers.map((customer) => {
      const issued = customer.invoices.filter((invoice) => invoice.status !== "draft");
      // What's been paid towards a draft is in their favor until it's sent.
      const onDrafts = customer.invoices.filter((invoice) => invoice.status === "draft");
      const late = issued.filter((invoice) => invoiceDisplayStatus(invoice) === "overdue");
      return {
        id: customer.id,
        href: `/customers/${customer.id}`,
        cells: {
          customer: customer.name,
          email: customer.email,
          phone: customer.phone,
          invoiced: sum(issued, (invoice) => toNumber(invoice.total)),
          paid: sum(customer.invoices, invoicePaid),
          balance: round(sum(issued, invoiceBalance) - sum(onDrafts, invoicePaid)),
          late: sum(late, invoiceBalance),
        },
      };
    });
    const balance = (row: Row) => Number(row.cells.balance);
    const owing = all.filter((row) => balance(row) > 0);
    const credit = all.filter((row) => balance(row) < 0);
    const rows = chosen.show === "owing" ? owing : chosen.show === "credit" ? credit : all;
    const card = (label: string, list: Row[], filter?: string): Card => ({
      label,
      value: sum(list, balance),
      kind: "money",
      count: list.length,
      filter,
    });
    return {
      columns: [
        column("customer", "Name"),
        EMAIL,
        PHONE,
        column("invoiced", "Invoiced", "money"),
        column("paid", "Paid to date", "money"),
        BALANCE,
        column("late", "Late invoice balance", "money"),
      ],
      cards: [card("Outstanding", owing, "owing"), card("Credit", credit, "credit"), card("Total", all)],
      tables: [
        {
          rows,
          totals: sumCells(rows, "invoiced", "paid", "balance", "late"),
          note: "As in Jobber, Invoiced includes invoices that were voided later. The balance doesn't.",
        },
      ],
    };
  },
};

// ---- Work reports ------------------------------------------------------------------

const teamProductivity: Report = {
  slug: "team-productivity",
  title: "Team productivity",
  about: "Productivity metrics for each team member",
  dates: "Date",
  choices: [],
  sort: { key: "jobProductivity", dir: "desc" },
  async load({ range }) {
    const [users, jobs, entries] = await Promise.all([
      prisma.user.findMany({ select: { id: true, fullName: true, active: true } }),
      prisma.job.findMany({
        where: { appointments: { some: { startTime: instantsIn(range) } } },
        include: {
          lineItems: { select: { lineTotal: true, taxable: true } },
          appointments: { include: { team: { select: { userId: true } } } },
          timeEntries: true,
        },
      }),
      prisma.timeEntry.findMany({ where: { clockIn: instantsIn(range) } }),
    ]);

    const people = new Map(users.map((user) => [user.id, { visits: 0, revenue: 0, jobTime: 0, generalTime: 0 }]));
    for (const entry of entries) {
      const person = people.get(entry.userId)!;
      if (entry.jobId) person.jobTime += workedMinutes(entry);
      else person.generalTime += workedMinutes(entry);
    }

    const minutesBy = (list: typeof entries) => {
      const minutes = new Map<string, number>();
      for (const entry of list) minutes.set(entry.userId, (minutes.get(entry.userId) ?? 0) + workedMinutes(entry));
      return minutes;
    };
    const share = (revenue: number, team: string[], minutes: Map<string, number>) => {
      for (const [id, amount] of shareRevenue(revenue, team, minutes)) people.get(id)!.revenue += amount;
    };

    for (const job of jobs) {
      const { subtotal, discount } = totalsFor(job.lineItems, job);
      const revenue = round(subtotal - discount);
      const visits = job.appointments.filter(hasDate).map((visit) => ({
        day: businessDateString(visit.startTime),
        lastDay: businessDateString(visit.endTime),
        done: visit.status === "done",
        team: visit.team.map((member) => member.userId),
      }));
      const inPeriod = visits.filter((visit) => inRange(visit.day, range));
      for (const visit of inPeriod) if (visit.done) for (const id of visit.team) people.get(id)!.visits += 1;

      if (job.type !== "recurring") {
        // Counts in the period its last visit falls in.
        const last = visits.reduce((day, visit) => (visit.day > day ? visit.day : day), "");
        if (inRange(last, range)) share(revenue, visits.flatMap((visit) => visit.team), minutesBy(job.timeEntries));
      } else if (storedBilling(job.billing).type === "visit") {
        // Time is on the job here, not on a visit, so it's what was tracked on the visit's days.
        for (const visit of inPeriod) {
          const during = job.timeEntries.filter((entry) => inRange(businessDateString(entry.clockIn), { from: visit.day, to: visit.lastDay }));
          share(revenue, visit.team, minutesBy(during));
        }
      }
    }

    const rows: Row[] = users.flatMap((user) => {
      const { visits, revenue, jobTime, generalTime } = people.get(user.id)!;
      const total = jobTime + generalTime;
      // Someone who has left, or an account that isn't a person, only when there's something to show.
      if (!visits && !revenue && !total) return [];
      return [
        {
          id: user.id,
          cells: {
            name: user.fullName,
            visits,
            revenue: round(revenue),
            jobTime,
            generalTime,
            totalTime: total,
            jobProductivity: perHour(revenue, jobTime),
            overallProductivity: perHour(revenue, total),
          },
        },
      ];
    });
    const totals = sumCells(rows, "revenue", "jobTime", "generalTime", "totalTime");
    return {
      columns: [
        { key: "name", label: "Name" },
        { key: "visits", label: "Visits", kind: "count" },
        { key: "revenue", label: "Job revenue", kind: "money" },
        { key: "jobTime", label: "Time tracked on jobs", kind: "minutes" },
        { key: "generalTime", label: "General time tracked", kind: "minutes" },
        { key: "totalTime", label: "Total time tracked", kind: "minutes" },
        { key: "jobProductivity", label: "Job productivity", kind: "perHour" },
        { key: "overallProductivity", label: "Overall productivity", kind: "perHour" },
      ],
      cards: [
        { label: "Job revenue", value: totals.revenue!, kind: "money" },
        { label: "Time tracked", value: totals.totalTime!, kind: "minutes" },
      ],
      // Visits aren't added up: one with two people counts for both.
      tables: [{ rows, totals }],
    };
  },
};

const timesheets: Report = {
  slug: "timesheets",
  title: "Timesheets",
  about: "All time tracked for the team",
  dates: "Date",
  choices: [],
  sort: { key: "name", dir: "asc" },
  async load({ range }) {
    const entries = await prisma.timeEntry.findMany({
      where: { clockIn: instantsIn(range) },
      orderBy: { clockIn: "asc" },
      include: { user: { select: { fullName: true } }, request: WITH_WORK.request, job: { select: { number: true, title: true, customer: { select: { name: true } } } } },
    });
    const rows: Row[] = entries.map((entry) => ({
      id: entry.id,
      href: `/time/${entry.id}`,
      cells: {
        name: entry.user.fullName,
        date: businessDateString(entry.clockIn),
        start: formatTime(entry.clockIn),
        end: entry.clockOut ? formatTime(entry.clockOut) : "Still running",
        time: workedMinutes(entry),
        work: entry.job ? `Job #${entry.job.number} - ${entry.job.customer.name}` : workTitle(entry),
        note: entry.notes,
      },
    }));
    const people = new Map<string, number>();
    for (const { cells } of rows) people.set(String(cells.name), (people.get(String(cells.name)) ?? 0) + Number(cells.time));
    const totals = sumCells(rows, "time");
    return {
      columns: [
        column("name", "Name"),
        column("date", "Date", "date"),
        column("start", "Start time"),
        column("end", "End time"),
        column("time", "Hours", "hours"),
        column("work", "Working on"),
        column("note", "Note"),
      ],
      cards: [{ label: "Total hours", value: totals.time!, kind: "hours", count: rows.length }],
      overview: {
        title: "Hours",
        lines: [...people].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value, kind: "hours" })),
      },
      tables: [{ rows, totals }],
    };
  },
};

// ---- Expense reports ---------------------------------------------------------------

const expenses: Report = {
  slug: "expenses",
  title: "Expenses",
  about: "All tracked expenses and their details",
  dates: "Date",
  choices: [
    {
      name: "for",
      label: "Reimburse",
      options: allAnd([
        { value: "yes", label: "To be reimbursed" },
        { value: "no", label: "Not reimbursable" },
      ]),
    },
  ],
  sort: { key: "date", dir: "desc" },
  async load({ range, chosen }) {
    const list = await prisma.expense.findMany({
      where: { spentOn: daysIn(range), ...(chosen.for === "yes" ? { reimburseToId: { not: null } } : chosen.for === "no" ? { reimburseToId: null } : {}) },
      include: {
        job: { select: { number: true, title: true, customer: { select: { name: true } } } },
        vendor: { select: { name: true } },
        enterer: { select: { fullName: true } },
        reimburseTo: { select: { fullName: true } },
      },
    });
    const rows: Row[] = list.map((expense) => ({
      id: expense.id,
      href: `/expenses/${expense.id}`,
      cells: {
        name: expense.name,
        date: expense.spentOn,
        description: expense.description,
        vendor: expense.vendor?.name ?? null,
        customer: expense.job?.customer.name ?? null,
        job: expense.job ? `#${expense.job.number} ${expense.job.title}` : null,
        enteredBy: expense.enterer.fullName,
        reimburseTo: expense.reimburseTo?.fullName ?? null,
        amount: toNumber(expense.amount),
      },
    }));
    const totals = sumCells(rows, "amount");
    return {
      columns: [
        column("name", "Item name"),
        column("description", "Details"),
        column("amount", "Total", "money"),
        column("enteredBy", "Entered by"),
        column("reimburseTo", "Reimbursable to"),
        column("job", "Job #"),
        column("customer", "Customer"),
        column("vendor", "Vendor"),
        column("date", "Date", "date"),
      ],
      cards: [{ label: "Expenses", value: totals.amount!, kind: "money", count: rows.length }],
      tables: [{ rows, totals }],
    };
  },
};

/** Under Jobber's headings, in its order. */
export const REPORT_GROUPS: { title: string; reports: Report[] }[] = [
  {
    title: "Financial reports",
    reports: [projectedIncome, transactions, invoices, taxation, agedReceivables, badDebt, customerBalances],
  },
  { title: "Work reports", reports: [teamProductivity, timesheets] },
  { title: "Expense reports", reports: [expenses] },
];

// What a report shows also needs its own permission, as in Jobber.
export function maySeeReport(access: Access, slug: string): boolean {
  if (!isOn(access, "reports")) return false;
  if (slug === "timesheets") return allows(access, "time", "all");
  if (slug === "expenses") return allows(access, "expenses", "all");
  if (slug === "team-productivity") return allows(access, "time", "all") && isOn(access, "pricing");
  return allows(access, "invoices", "view");
}

export const findReport = (slug: string): Report | undefined =>
  REPORT_GROUPS.flatMap((group) => group.reports).find((report) => report.slug === slug);

/** Weeks start on the day set in Settings → Schedule. */
export const weekStart = async () => (await getSetting("schedule.view")).weekStartsOn;
