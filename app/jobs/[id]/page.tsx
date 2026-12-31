import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { catalogOptions } from "@/lib/bundles";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import {
  addJobAttachment,
  addJobLineItem,
  addJobNote,
  createSimilarJob,
  deleteJob,
  deleteJobAttachment,
  deleteJobLineItem,
  deleteJobNote,
  reopenJob,
  scheduleJob,
  setJobStatus,
  setVisitDone,
  updateJobLineItem,
  updateJobPricing,
} from "../actions";
import { clockIn, clockOut } from "../../time/actions";
import { createInvoice, removePaymentSchedule, savePaymentSchedule } from "../../invoices/actions";
import { PaymentSchedule } from "./PaymentSchedule";
import { RecurringBilling } from "./RecurringBilling";
import { FinishJobButton } from "./FinishJobButton";
import { ScheduleForm } from "./ScheduleForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LineItemsTable } from "@/components/LineItemsTable";
import { MoreMenu } from "@/components/MoreMenu";
import { PricingForm } from "@/components/PricingForm";
import { PrintButton } from "@/components/PrintButton";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { money } from "@/lib/money";
import { invoiceBalance, invoiceDisplayStatus } from "@/lib/invoices";
import { billedAsRecurring, withInvoices } from "@/lib/job-billing";
import { laborCost, lineItemsCost } from "@/lib/job-costs";
import { formatHoursMinutes, workedMinutes } from "@/lib/hours";
import { editStartHref } from "@/lib/time-back";
import { APPROVAL_LABELS, isGeneral, workTitle } from "@/lib/time-work";
import { describeRepeat, storedSchedule } from "@/lib/recurrence";
import { isActive, scheduleState } from "@/lib/payment-schedule";
import { reminderIsOpen } from "@/lib/recurring-billing";
import { toNumber, totalsFooter, totalsFor } from "@/lib/totals";
import { JOB_STATUS_TONES, invoiceStatusLabel, jobListStatus, jobStatusLabel, jobTypeLabel, visitIsLate, visitIsOpen, visitIsUnscheduled } from "@/lib/work-status";
import { LineItemForm } from "@/components/LineItemForm";
import { getSetting } from "@/lib/settings";
import { businessDateString, formatCalendarDate, formatDate, formatDateTime, formatTime } from "@/lib/time";
import { WITH_TEAM, hasDate, teamNames, usualHours, visitEnd, visitStart, visitWhen } from "@/lib/visits";
import { TeamPicker } from "@/components/TeamPicker";
import { VisitTimeFields } from "@/components/VisitTimeFields";
import { LiveTimer } from "@/components/LiveTimer";
import { CopiedFromJobber } from "@/components/testing/CopiedFromJobber"; // TESTING

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".webp"];

const ERRORS: Record<string, string> = {
  billing: "Billing not saved. Check how often this job is invoiced.",
  reminder: "Reminder not added. It needs a date.",
  "visit-missing": "Visit not added. It needs a start and an end.",
  "visit-times": "Visit not added. It has to end after it starts.",
  schedule: "Every payment on this job's schedule is already invoiced.",
  "nothing-left": "Invoice not created. The job's total is already invoiced.",
  "schedule-invoiced": "The payment schedule has an invoice, so it can't be removed. Void or delete the invoice first.",
};

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string; timer?: string };
}) {
  const session = await requireSession();

  const [canViewFinancials, canEditJobs] = await Promise.all([
    hasPermission(session.userId, "view_financials"),
    hasPermission(session.userId, "edit_jobs"),
  ]);
  const [job, technicians, openEntry, inventoryOptions, lowStockThreshold, taxRates, billing, scheduleView] = await Promise.all([
    prisma.job.findUnique({
      where: { id: params.id },
      include: {
        customer: true,
        property: true,
        lineItems: { orderBy: { createdAt: "asc" } },
        appointments: { orderBy: { startTime: "asc" }, include: { ...WITH_TEAM, invoices: { select: { id: true, number: true, status: true } } } },
        timeEntries: { orderBy: { clockIn: "desc" }, include: { user: true } },
        invoices: { orderBy: { createdAt: "desc" }, include: { payments: true, lineItems: true } },
        // Like their time, people without access to the figures see only their own.
        expenses: {
          where: canViewFinancials ? {} : { enteredBy: session.userId },
          orderBy: { spentOn: "desc" },
          include: { enterer: { select: { fullName: true } } },
        },
        notes: { orderBy: { createdAt: "desc" }, include: { user: true } },
        attachments: { orderBy: { createdAt: "desc" }, include: { uploader: true } },
        quotes: true,
        paymentSchedule: { orderBy: { position: "asc" } },
        invoiceReminders: { orderBy: [{ dueOn: "asc" }, { createdAt: "asc" }], include: { invoice: { select: { status: true } } } },
      },
    }),
    prisma.user.findMany({
      where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
      orderBy: { fullName: "asc" },
    }),
    prisma.timeEntry.findFirst({
      where: { userId: session.userId, clockOut: null },
      include: { job: true },
    }),
    catalogOptions({ withCost: canViewFinancials }),
    getSetting("inventory.lowStockThreshold"),
    getSetting("billing.taxRates"),
    getSetting("billing.invoices"),
    getSetting("schedule.view"),
  ]);

  if (!job) notFound();

  const addLineItemForJob = addJobLineItem.bind(null, job.id);
  const lastVisit = job.appointments.filter(hasDate).sort((a, b) => b.endTime.getTime() - a.endTime.getTime())[0];
  const scheduleThisJob = scheduleJob.bind(null, job.id);
  const clockInToThisJob = clockIn.bind(null, job.id);
  const createInvoiceForJob = createInvoice.bind(null, job.id);
  const addNoteForJob = addJobNote.bind(null, job.id);
  const addAttachmentForJob = addJobAttachment.bind(null, job.id);
  const totals = totalsFor(job.lineItems, job);
  const schedule = scheduleState(totals.total, withInvoices(job.paymentSchedule, job.invoices), job.invoices);
  const hasSchedule = schedule.rows.length > 0;
  // Invoices of a schedule are listed on it; only the void ones are listed apart.
  const listedInvoices = hasSchedule ? job.invoices.filter((invoice) => !isActive(invoice)) : job.invoices;


  // Job costing, as in Jobber: what's charged, less materials, labor and expenses.
  // A recurring job costs its line items each time it's invoiced.
  const perInvoice = billedAsRecurring(job);
  const oncePrice = totals.subtotal - totals.discount;
  const beforeTax = (invoice: Parameters<typeof totalsFor>[1] & { lineItems: Parameters<typeof totalsFor>[0] }) => {
    const { subtotal, discount } = totalsFor(invoice.lineItems, invoice);
    return subtotal - discount;
  };
  const price = perInvoice ? job.invoices.filter(isActive).reduce((sum, invoice) => sum + beforeTax(invoice), 0) : oncePrice;
  const materialCost = lineItemsCost(job.lineItems) * (perInvoice && oncePrice > 0 ? price / oncePrice : 1);
  const uncosted = job.lineItems.filter((item) => item.unitCost === null).length;
  const laborMinutes = job.timeEntries.reduce((sum, entry) => sum + workedMinutes(entry), 0);
  const laborTotal = job.timeEntries.reduce((sum, entry) => sum + (laborCost(entry) ?? 0), 0);
  const missingRates = Array.from(
    new Set(job.timeEntries.filter((entry) => laborCost(entry) === null).map((entry) => entry.user.fullName)),
  );
  const expenseTotal = job.expenses.reduce((sum, expense) => sum + toNumber(expense.amount), 0);
  const profit = price - materialCost - laborTotal - expenseTotal;

  const openReminders = job.invoiceReminders.filter(reminderIsOpen);
  const listStatus = jobListStatus({ ...job, invoiceReminders: openReminders });
  const openVisits = job.appointments.filter(visitIsOpen).length;
  const recurring = job.type === "recurring";
  const repeats = recurring ? storedSchedule(job.visitSchedule) : null;
  // An invoice doesn't end a recurring job, so one that's archived can go on.
  const finished = job.status === "completed" || job.status === "closed" || (perInvoice && job.status === "invoiced");
  const isArchived = listStatus === "archived";
  const canDelete =
    job.timeEntries.length + job.invoices.length + job.expenses.length + job.attachments.length + job.notes.length === 0;
  const address = job.property.address;

  return (
    <main>
      <div className="record-header">
        <span>
          <span className={JOB_STATUS_TONES[listStatus]}>{jobStatusLabel(listStatus)}</span>
        </span>
        {canEditJobs && (
          <div className="record-actions no-print">
            <Link href={`/jobs/${job.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
            <MoreMenu>
              {finished && (
                <form action={setJobStatus.bind(null, job.id, "scheduled", undefined)}>
                  <button type="submit" className="row-menu-item">
                    Reopen Job
                  </button>
                </form>
              )}
              {job.status !== "closed" && (
                <FinishJobButton
                  label="Close Job"
                  className="row-menu-item"
                  openVisits={openVisits}
                  finish={setJobStatus.bind(null, job.id, "closed")}
                />
              )}
              <form action={createSimilarJob.bind(null, job.id)}>
                <button type="submit" className="row-menu-item">
                  Create Similar Job
                </button>
              </form>
              <PrintButton />
              {canDelete && (
                <ConfirmButton
                  action={deleteJob.bind(null, job.id)}
                  label="Delete"
                  question="Delete this job and its visits?"
                  className="row-menu-item danger"
                />
              )}
            </MoreMenu>
            {finished ? (
              <form action={reopenJob.bind(null, job.id)}>
                <button type="submit" className="btn btn-secondary">
                  Reopen Job
                </button>
              </form>
            ) : (
              job.status !== "invoiced" && (
                <FinishJobButton label="Complete Job" className="btn" openVisits={openVisits} finish={setJobStatus.bind(null, job.id, "completed")} />
              )
            )}
          </div>
        )}
      </div>
      <h1 className="record-title">
        <span className="record-number">Job #{job.number}</span>
        {job.title}
      </h1>
      <CopiedFromJobber kind="job" id={job.id} />

      {searchParams.error && ERRORS[searchParams.error] && (
        <p className="notice notice-danger" role="alert">
          {ERRORS[searchParams.error]}
        </p>
      )}

      <div className="card detail-grid">
        <div>
          <p className="detail-label">Customer</p>
          <p>
            {canEditJobs ? (
              <Link href={`/customers/${job.customer.id}`}>{job.customer.name}</Link>
            ) : (
              job.customer.name
            )}
          </p>
          {job.customer.phone && (
            <p>
              <a href={`tel:${job.customer.phone}`}>{job.customer.phone}</a>
            </p>
          )}
        </div>
        <div>
          <p className="detail-label">Property address</p>
          {job.property.label && <p>{job.property.label}</p>}
          {address ? (
            <p>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noreferrer"
                title="Open in Google Maps"
              >
                {address}
              </a>
            </p>
          ) : (
            !job.property.label && <p>—</p>
          )}
          {job.property.accessNotes && <p className="meta">{job.property.accessNotes}</p>}
        </div>
        <div>
          <p className="detail-label">Job details</p>
          <dl className="detail-list">
            <dt>Job type</dt>
            <dd>{jobTypeLabel(job.type)}</dd>
            {repeats && (
              <>
                <dt>Repeats</dt>
                <dd>{describeRepeat(repeats)}</dd>
              </>
            )}
            <dt>Starts</dt>
            <dd>{recurring && job.scheduledStart
                ? formatDate(job.scheduledStart)
                : job.appointments[0]
                ? visitStart(job.appointments[0])
                : job.scheduledStart
                  ? formatDateTime(job.scheduledStart)
                  : "—"}</dd>
            <dt>Ends</dt>
            <dd>{recurring && job.scheduledEnd ? formatDate(job.scheduledEnd) : lastVisit ? visitEnd(lastVisit) : job.scheduledEnd ? formatDateTime(job.scheduledEnd) : "—"}</dd>
            {canViewFinancials && job.quotes[0] && (
              <>
                <dt>From quote</dt>
                <dd>
                  <Link href={`/quotes/${job.quotes[0].id}`}>
                    #{job.quotes[0].number} {job.quotes[0].title}
                  </Link>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      {canViewFinancials && (
        <div className="card no-print">
          <p className="section-title">Job costing</p>
          <div className="costing">
            {[
              { label: perInvoice ? "Invoiced so far" : "Total price", value: money(price) },
              { label: "Line item cost", value: money(-materialCost) },
              { label: "Labor", value: money(-laborTotal) },
              { label: "Expenses", value: money(-expenseTotal) },
              {
                label: price > 0 ? `Profit (${Math.round((profit / price) * 100)}%)` : "Profit",
                value: money(profit),
              },
            ].map((figure) => (
              <p key={figure.label} className="side-figure">
                <strong>{figure.value}</strong>
                <span className="meta">{figure.label}</span>
              </p>
            ))}
          </div>
          <p className="meta">
            {perInvoice
              ? "Invoiced is after discount and before tax, and line items cost what they do on each invoice. An invoice that's also for other jobs counts in full."
              : "Price is after discount and before tax."}
            {uncosted > 0 && ` ${uncosted} line item${uncosted === 1 ? " has" : "s have"} no unit cost yet.`}
          </p>
        </div>
      )}

      {job.description && (
        <div className="card">
          <p className="section-title">Instructions</p>
          <p className="pre-line">{job.description}</p>
        </div>
      )}

      <div className="card">
        <p className="section-title">Product / Service</p>
        {job.lineItems.length === 0 ? (
          <p className="empty">No line items yet.</p>
        ) : (
          <LineItemsTable
            canEdit={canEditJobs}
            showMoney={canViewFinancials}
            items={job.lineItems.map((item) => ({
              id: item.id,
              description: item.description,
              quantity: item.quantity.toNumber(),
              // Prices stay on the server for people who may not see them.
              unitPrice: canViewFinancials ? item.unitPrice.toNumber() : 0,
              lineTotal: canViewFinancials ? item.lineTotal.toNumber() : 0,
              taxable: item.taxable,
              unitCost: canViewFinancials ? (item.unitCost?.toNumber() ?? null) : undefined,
              update: updateJobLineItem.bind(null, job.id, item.id),
              remove: deleteJobLineItem.bind(null, job.id, item.id),
            }))}
            footer={canViewFinancials ? totalsFooter(totals, job) : undefined}
          />
        )}
        {canEditJobs && job.invoices.length > 0 && (
          <p className="meta no-print">
            {hasSchedule
              ? "Invoices keep their own lines: changing them here changes the payments that aren't invoiced yet."
              : "The invoice keeps its own lines: changing them here doesn't change it."}
          </p>
        )}

        {canEditJobs && (
          <div className="no-print">
            <LineItemForm
              key={job.lineItems.length}
              action={addLineItemForJob}
              inventoryItems={inventoryOptions}
              lowStockThreshold={lowStockThreshold}
              showCost={canViewFinancials}
            />
            {canViewFinancials && (
              <PricingForm action={updateJobPricing.bind(null, job.id)} pricing={job} rates={taxRates.rates} />
            )}
          </div>
        )}
      </div>

      <div className="card">
        <p className="section-title">Scheduled visits</p>
        {recurring && canEditJobs && !isArchived && (
          <p className="no-print">
            <Link href={`/jobs/${job.id}/visits`} className="btn btn-secondary">
              {job.appointments.length > 0 ? "Edit All Visits" : "Schedule Visits"}
            </Link>
          </p>
        )}
        {job.appointments.length === 0 ? (
          <p className="empty">Not scheduled yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date and time</th>
                  <th>Assigned</th>
                  <th>Instructions</th>
                  <th>Status</th>
                  <th className="no-print">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {job.appointments.map((visit) => {
                  const done = visit.status === "done";
                  return (
                    <tr key={visit.id}>
                      <td className="nowrap">{visitWhen(visit)}</td>
                      <td className="cell-text">{teamNames(visit.team)}</td>
                      <td className="cell-text">{visit.instructions ?? "—"}</td>
                      <td>
                        {visitIsLate(visit) ? (
                          <span className="badge badge-danger">Overdue</span>
                        ) : visitIsUnscheduled(visit) ? (
                          <span className="badge badge-warning">Unscheduled</span>
                        ) : (
                          <span className={statusBadgeClass(visit.status)}>
                            {done ? "Completed" : formatEnum(visit.status)}
                          </span>
                        )}
                        {canViewFinancials &&
                          visit.invoices
                            .filter(isActive)
                            .map((invoice) => (
                              <div key={invoice.id} className="row-sub">
                                <Link href={`/invoices/${invoice.id}`}>Invoice #{invoice.number}</Link>
                              </div>
                            ))}
                      </td>
                      <td className="row-actions no-print">
                        {(canEditJobs || visit.team.some((member) => member.userId === session.userId)) && (
                          <form action={setVisitDone.bind(null, visit.id, job.id, !done)}>
                            <button type="submit" className="btn-text">
                              {done ? "Mark Incomplete" : "Complete"}
                            </button>
                          </form>
                        )}
                        {canEditJobs && (
                          <Link href={`/jobs/${job.id}/visits/${visit.id}`} className="btn-text">
                            Edit
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {canEditJobs && (
          <details className="add-panel no-print" key={job.appointments.length}>
            <summary className="btn btn-secondary">New Visit</summary>
            <form action={scheduleThisJob} className="stack divider-top">
              <VisitTimeFields usual={usualHours(scheduleView)} />
              <TeamPicker team={technicians.map(({ id, fullName }) => ({ id, fullName }))} />
              <div className="field">
                <label htmlFor="instructions">Visit instructions</label>
                <textarea id="instructions" name="instructions" rows={3} />
              </div>
              <div>
                <button type="submit" className="btn">
                  Save Visit
                </button>
              </div>
            </form>
          </details>
        )}
      </div>

      <div className="card">
        <p className="section-title">Labor</p>

        {job.timeEntries.length === 0 ? (
          <p className="empty">No time logged yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Team member</th>
                  <th>Clock In</th>
                  <th>Clock Out</th>
                  <th>Billable</th>
                  <th>Status</th>
                  <th className="num">Hours</th>
                  {canViewFinancials && <th className="num">Cost</th>}
                </tr>
              </thead>
              <tbody>
                {job.timeEntries.map((entry) => {
                  const cost = canViewFinancials ? laborCost(entry) : null;
                  return (
                    <tr key={entry.id}>
                      <td>{entry.user.fullName}</td>
                      <td className="nowrap">{formatDateTime(entry.clockIn)}</td>
                      <td className="nowrap">
                        {entry.clockOut ? (
                          formatDateTime(entry.clockOut)
                        ) : (
                          <>
                            In progress · <LiveTimer since={entry.clockIn} />
                          </>
                        )}
                      </td>
                      <td>{entry.billable ? "Yes" : "No"}</td>
                      <td>
                        <span className={statusBadgeClass(entry.approvalStatus)}>
                          {APPROVAL_LABELS[entry.approvalStatus]}
                        </span>
                      </td>
                      <td className="num">{entry.clockOut ? formatHoursMinutes(workedMinutes(entry)) : "—"}</td>
                      {canViewFinancials && (
                        <td className="num">{!entry.clockOut ? "—" : cost === null ? "No rate" : money(cost)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} className="num">
                    <strong>Total</strong>
                  </td>
                  <td className="num">
                    <strong>{formatHoursMinutes(laborMinutes)}</strong>
                  </td>
                  {canViewFinancials && (
                    <td className="num">
                      <strong>{money(laborTotal)}</strong>
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {canViewFinancials && missingRates.length > 0 && (
          <p className="meta no-print">
            No labor cost per hour is set for {missingRates.join(", ")}, so their time isn&apos;t in the cost. An admin
            can set it in Manage Team.
          </p>
        )}

        <div className="divider-top">
          {openEntry && openEntry.jobId === job.id ? (
            <>
            <p className="timer-row">
              <LiveTimer since={openEntry.clockIn} className="live-timer-large" />
              <span className="meta">Clocked in at {formatTime(openEntry.clockIn)}</span>
              <Link href={editStartHref(openEntry.id, `/jobs/${job.id}`)} className="btn-text">
                Edit start time
              </Link>
            </p>
            <form
              action={clockOut.bind(null, openEntry.id)}
              className="form-inline"
            >
              <div className="field">
                <label htmlFor="breakMinutes">Break (minutes)</label>
                <input
                  id="breakMinutes"
                  name="breakMinutes"
                  type="number"
                  min="0"
                  defaultValue="0"
                />
              </div>
              <div className="field field-inline">
                <input id="billable" name="billable" type="checkbox" defaultChecked />
                <label htmlFor="billable">Billable</label>
              </div>
              <div className="field">
                <label htmlFor="notes">Notes</label>
                <input id="notes" name="notes" />
              </div>
              {openEntry.resumeGeneral && <input type="hidden" name="resume" value="on" />}
              <button type="submit" className="btn">
                {openEntry.resumeGeneral ? "Stop Timer" : "Clock Out"}
              </button>
            </form>
            {openEntry.resumeGeneral && (
              <p className="meta">You&apos;ll go back to General time. Done working? Use Clock Out at the top instead.</p>
            )}
            </>
          ) : (
            <>
            {openEntry && isGeneral(openEntry) && searchParams.timer === "general" ? (
              <p className="notice notice-warning" role="status">
                <strong>You&apos;re still on the clock.</strong> This job&apos;s timer stopped and General time is running
                again. Clock out when you&apos;re done working.
              </p>
            ) : openEntry ? (
              <p className="meta">
                You&apos;re timing{" "}
                {openEntry.jobId ? (
                  <Link href={`/jobs/${openEntry.jobId}`}>{workTitle(openEntry)}</Link>
                ) : (
                  workTitle(openEntry)
                )}
                . Clocking in here stops that timer.
              </p>
            ) : null}
            <form action={clockInToThisJob}>
              <button type="submit" className="btn">
                Clock In
              </button>
            </form>
            </>
          )}
        </div>
      </div>

      <div className="card no-print">
        <p className="section-title">{canViewFinancials ? "Expenses" : "My expenses"}</p>
        {job.expenses.length === 0 ? (
          <p className="empty">No expenses yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="table-clickable">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Date</th>
                  <th>Entered by</th>
                  <th>Receipt</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {job.expenses.map((expense) => (
                  <tr key={expense.id}>
                    <td className="cell-text">
                      <Link href={`/expenses/${expense.id}`} className="row-link">
                        {expense.name}
                      </Link>
                    </td>
                    <td className="nowrap">{formatCalendarDate(expense.spentOn, { dateStyle: "medium" })}</td>
                    <td>{expense.enterer.fullName}</td>
                    <td>{expense.receiptUrl ? "Yes" : "—"}</td>
                    <td className="num">{money(expense.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4} className="num">
                    <strong>Total</strong>
                  </td>
                  <td className="num">
                    <strong>{money(expenseTotal)}</strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <Link href={`/expenses/new?job=${job.id}`} className="btn btn-secondary add-panel">
          New Expense
        </Link>
      </div>

      <div className="card">
        <p className="section-title">Notes</p>
        {job.notes.length === 0 ? (
          <p className="empty">No notes yet.</p>
        ) : (
          <div className="stack">
            {job.notes.map((note) => (
              <div key={note.id}>
                <div className="attachment-head">
                  <p className="meta">
                    <strong>{note.user.fullName}</strong> — {formatDateTime(note.createdAt)}
                  </p>
                  {(canEditJobs || note.userId === session.userId) && (
                    <ConfirmButton
                      action={deleteJobNote.bind(null, note.id)}
                      label="Delete"
                      question="Delete this note?"
                    />
                  )}
                </div>
                <p>{note.body}</p>
              </div>
            ))}
          </div>
        )}

        <form action={addNoteForJob} className="stack divider-top">
          <div className="field">
            <label htmlFor="body">Add a note</label>
            <textarea id="body" name="body" rows={3} required />
          </div>
          <div>
            <button type="submit" className="btn btn-secondary">
              Add Note
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Attachments</p>
        {job.attachments.length === 0 ? (
          <p className="empty">No attachments yet.</p>
        ) : (
          <div className="stack">
            {job.attachments.map((attachment) => {
              const isImage = IMAGE_EXTENSIONS.some((ext) =>
                attachment.fileUrl.toLowerCase().endsWith(ext),
              );
              return (
                <div key={attachment.id}>
                  <div className="attachment-head">
                    <p className="meta">
                      <strong>{attachment.uploader.fullName}</strong> —{" "}
                      {formatDateTime(attachment.createdAt)}
                      {attachment.category && (
                        <>
                          {" "}
                          · <span className="badge">{formatEnum(attachment.category)}</span>
                        </>
                      )}
                    </p>
                    {(canEditJobs || attachment.uploadedBy === session.userId) && (
                      <ConfirmButton
                        action={deleteJobAttachment.bind(null, attachment.id)}
                        label="Delete"
                        question={isImage ? "Delete this photo?" : "Delete this file?"}
                      />
                    )}
                  </div>
                  {isImage ? (
                    <a href={attachment.fileUrl} target="_blank" rel="noreferrer">
                      <img
                        src={attachment.fileUrl}
                        alt={attachment.category ? formatEnum(attachment.category) : "Attachment"}
                        className="attachment-thumb"
                      />
                    </a>
                  ) : (
                    <a href={attachment.fileUrl} target="_blank" rel="noreferrer">
                      View file
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <form action={addAttachmentForJob} className="form-inline divider-top">
          <div className="field">
            <label htmlFor="file">File</label>
            <input id="file" name="file" type="file" required />
          </div>
          <button type="submit" className="btn btn-secondary">
            Upload
          </button>
        </form>
      </div>

      {canViewFinancials && (
        <div className="card no-print" id="billing">
          <p className="section-title">{hasSchedule ? "Payment schedule" : perInvoice ? "Billing" : "Invoices"}</p>
          {perInvoice && <RecurringBilling job={job} reminders={openReminders} />}
          {perInvoice && listedInvoices.length > 0 && <p className="detail-label divider-top">Invoices</p>}
          {hasSchedule && <PaymentSchedule jobId={job.id} totals={totals} state={schedule} />}
          {hasSchedule && listedInvoices.length > 0 && <p className="detail-label divider-top">Void invoices</p>}
          {listedInvoices.length > 0 && (
            <div className="table-scroll">
              <table className="table-clickable">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Due</th>
                    <th>Status</th>
                    <th className="num">Total</th>
                    <th className="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {listedInvoices.map((invoice) => {
                    const status = invoiceDisplayStatus(invoice);
                    return (
                      <tr key={invoice.id}>
                        <td>
                          <Link href={`/invoices/${invoice.id}`} className="row-link">
                            #{invoice.number}
                          </Link>
                        </td>
                        <td className="nowrap">
                          {invoice.dueDate ? formatCalendarDate(invoice.dueDate, { dateStyle: "medium" }) : "—"}
                        </td>
                        <td>
                          <span className={statusBadgeClass(status)}>{invoiceStatusLabel(status)}</span>
                        </td>
                        <td className="num">{money(invoice.total)}</td>
                        <td className="num">{money(invoiceBalance(invoice))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {/* One invoice for the whole job, or split it up. */}
          {!perInvoice && !hasSchedule && !job.invoices.some(isActive) && (
            <form action={createInvoiceForJob} className={listedInvoices.length > 0 ? "divider-top" : undefined}>
              <button type="submit" className="btn">
                Create Invoice ({money(totalsFor(job.lineItems, { ...job, sharedDiscount: true }).total)})
              </button>
            </form>
          )}
          {(hasSchedule || (!recurring && totals.total > 0 && !job.invoices.some(isActive))) && (
            <ScheduleForm
              // Starts afresh when what's saved or invoiced changes.
              key={JSON.stringify([totals.total, schedule.billed, job.paymentSchedule])}
              jobTotal={totals.total}
              billed={schedule.billed}
              rows={schedule.rows.map(({ id, name, invoice, total, percent }) => ({
                id,
                name,
                total,
                percent,
                invoiceNumber: invoice?.number ?? null,
              }))}
              splitBy={job.paymentSchedule.some((item) => item.amount !== null) ? "amount" : "percent"}
              defaults={{ split: billing.scheduleSplit, name: billing.paymentName }}
              save={savePaymentSchedule.bind(null, job.id)}
              remove={removePaymentSchedule.bind(null, job.id)}
            />
          )}
        </div>
      )}
    </main>
  );
}
