import Link from "next/link";
import { statusBadgeClass } from "@/lib/format";
import { invoiceBalance, invoiceDisplayStatus, type InvoiceLike } from "@/lib/invoices";
import { money } from "@/lib/money";
import type { scheduleState } from "@/lib/payment-schedule";
import { formatCalendarDate } from "@/lib/time";
import type { Totals } from "@/lib/totals";
import { invoiceStatusLabel } from "@/lib/work-status";
import { createScheduledInvoice } from "../../invoices/actions";

type JobInvoice = InvoiceLike & { id: string; number: number };

// The payments a job is billed in, as in Jobber: how much is paid, waiting or
// still to invoice, and a Create button for each one not invoiced yet.
export function PaymentSchedule({
  jobId,
  totals,
  state,
}: {
  jobId: string;
  totals: Totals;
  state: ReturnType<typeof scheduleState<JobInvoice>>;
}) {
  const { rows, paid, awaiting, draft, remaining, openCount, percentOf } = state;
  const standing = [
    { label: "Paid", amount: paid },
    { label: "Awaiting payment", amount: awaiting },
    { label: "Draft", amount: draft },
    { label: "Remaining", amount: remaining },
  ];
  // Open payments share what's left, so only these two can be wrong.
  const problem =
    remaining < 0
      ? `The invoices come to ${money(-remaining)} more than the job. Lower a draft invoice, or check the job's line items.`
      : remaining > 0 && openCount === 0
        ? `${money(remaining)} of this job isn't on any payment. Add an invoice to the payment schedule to bill it.`
        : null;

  return (
    <>
      <p>
        Total: <strong>{money(totals.total)}</strong>
      </p>
      <p className="meta">
        {money(totals.subtotal)} subtotal - {money(totals.discount)} discount + {money(totals.tax)} tax
      </p>
      <dl className="schedule-standing">
        {standing.map(({ label, amount }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {percentOf(amount).toFixed(2)}% ({money(amount)})
            </dd>
          </div>
        ))}
      </dl>
      {problem && (
        <p className="notice notice-warning" role="alert">
          {problem}
        </p>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Payment</th>
              <th>Invoice</th>
              <th>Due</th>
              <th>Status</th>
              <th className="num">Percent</th>
              <th className="num">Total</th>
              <th className="num">Balance</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, name, invoice, total, percent }) => {
              const status = invoice && invoiceDisplayStatus(invoice);
              return (
                <tr key={id}>
                  <td className="cell-text">{name}</td>
                  <td>{invoice ? <Link href={`/invoices/${invoice.id}`}>#{invoice.number}</Link> : "—"}</td>
                  <td className="nowrap">
                    {invoice?.dueDate ? formatCalendarDate(invoice.dueDate, { dateStyle: "medium" }) : "—"}
                  </td>
                  <td>
                    {status ? (
                      <span className={statusBadgeClass(status)}>{invoiceStatusLabel(status)}</span>
                    ) : (
                      <span className="badge">Upcoming</span>
                    )}
                  </td>
                  <td className="num">{percent}%</td>
                  <td className="num">{money(total)}</td>
                  <td className="num">{money(invoice ? invoiceBalance(invoice) : total)}</td>
                  <td className="row-actions">
                    {!invoice && total > 0 && (
                      <form action={createScheduledInvoice.bind(null, jobId, id)}>
                        <button type="submit" className="btn btn-small" aria-label={`Create the invoice for ${name}`}>
                          Create
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
