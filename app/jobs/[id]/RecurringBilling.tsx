import Link from "next/link";
import { ConfirmButton } from "@/components/ConfirmButton";
import { SubmitButton } from "@/components/SubmitButton";
import { money } from "@/lib/money";
import { storedSchedule } from "@/lib/recurrence";
import { BILLING_TYPES, describeFrequency, jobTerm, storedBilling, visitsToBill, visitsTotal } from "@/lib/recurring-billing";
import { businessDateString, formatCalendarDate, formatDate } from "@/lib/time";
import type { Pricing } from "@/lib/totals";
import { createPeriodInvoice } from "../../invoices/actions";
import { addInvoiceReminder, dismissInvoiceReminder } from "../actions";
import { BillingForm } from "./BillingForm";

const UPCOMING = 3; // how many of the later ones are listed

type Reminder = { id: string; dueOn: string; appointmentId: string | null };
type Job = Pricing & {
  id: string;
  billing: unknown;
  visitSchedule: unknown;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  lineItems: Parameters<typeof visitsTotal>[0];
  appointments: { id: string; status: string; startTime: Date | null; invoices: { status: string }[] }[];
};

// How a recurring job is billed, what's ready to invoice, and the reminders.
export function RecurringBilling({ job, reminders }: { job: Job; reminders: Reminder[] }) {
  const billing = storedBilling(job.billing);
  const term = jobTerm(storedSchedule(job.visitSchedule), job);
  const today = businessDateString();
  const perVisit = billing.type === "visit";
  const ready = visitsToBill(job.appointments).length;
  const later = reminders.filter((r) => r.dueOn > today);
  const listed = [...reminders.filter((r) => r.dueOn <= today), ...later.slice(0, UPCOMING)];
  const visitDay = (id: string | null) => job.appointments.find((visit) => visit.id === id)?.startTime;

  return (
    <>
      <dl className="detail-list">
        <dt>Billing type</dt>
        <dd>{BILLING_TYPES.find(({ value }) => value === billing.type)!.label}</dd>
        <dt>Invoicing</dt>
        <dd>{describeFrequency(billing, term?.start ?? today)}</dd>
        <dt>{perVisit ? "Each visit" : "Each invoice"}</dt>
        <dd>{money(visitsTotal(job.lineItems, job, 1))}</dd>
        {perVisit && (
          <>
            <dt>Not invoiced yet</dt>
            <dd>
              {ready === 1 ? "1 completed visit" : `${ready} completed visits`}
              {ready > 0 && ` (${money(visitsTotal(job.lineItems, job, ready))})`}
            </dd>
          </>
        )}
      </dl>
      <div className="button-row divider-top">
        {perVisit ? (
          <Link href={`/jobs/${job.id}/invoice`} className="btn">
            Create Invoice
          </Link>
        ) : (
          <form action={createPeriodInvoice.bind(null, job.id, null)}>
            <SubmitButton>Create Invoice</SubmitButton>
          </form>
        )}
      </div>
      {listed.length > 0 && (
        <div className="table-scroll add-panel">
          <table>
            <thead>
              <tr>
                <th>Invoice reminder</th>
                <th>Status</th>
                <th>
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {listed.map((reminder) => {
                const day = formatCalendarDate(reminder.dueOn, { dateStyle: "medium" });
                const visit = visitDay(reminder.appointmentId);
                return (
                  <tr key={reminder.id}>
                    <td className="cell-text">
                      {day}
                      {visit && <div className="row-sub">For the visit on {formatDate(visit)}</div>}
                    </td>
                    <td>
                      {reminder.dueOn <= today ? <span className="badge badge-warning">Due</span> : <span className="badge">Upcoming</span>}
                    </td>
                    <td className="row-actions">
                      {perVisit ? (
                        <Link href={`/jobs/${job.id}/invoice?reminder=${reminder.id}`} className="btn-text" aria-label={`Create the invoice of ${day}`}>
                          Create Invoice
                        </Link>
                      ) : (
                        <form action={createPeriodInvoice.bind(null, job.id, reminder.id)}>
                          <button type="submit" className="btn-text" aria-label={`Create the invoice of ${day}`}>
                            Create Invoice
                          </button>
                        </form>
                      )}
                      <ConfirmButton action={dismissInvoiceReminder.bind(null, job.id, reminder.id)} label="Delete" question="Delete this reminder?" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {later.length > UPCOMING && (
        <p className="meta">
          {later.length - UPCOMING} more after that, the last on {formatCalendarDate(later.at(-1)!.dueOn, { dateStyle: "medium" })}.
        </p>
      )}
      <details name="recurring-billing" className="add-panel" key={`billing ${JSON.stringify(job.billing)}`}>
        <summary className="btn btn-secondary">Edit Billing</summary>
        <BillingForm jobId={job.id} saved={billing} term={term} />
      </details>
      <details name="recurring-billing" className="add-panel" key={`reminder ${reminders.length}`}>
        <summary className="btn btn-secondary">Add Reminder</summary>
        <form action={addInvoiceReminder.bind(null, job.id)} className="form-inline divider-top">
          <div className="field">
            <label htmlFor="dueOn">Remind on</label>
            <input id="dueOn" name="dueOn" type="date" required defaultValue={today} />
          </div>
          <SubmitButton>Save Reminder</SubmitButton>
        </form>
      </details>
    </>
  );
}
