import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { catalogOptions } from "@/lib/bundles";
import { statusBadgeClass } from "@/lib/format";
import { termsLabel } from "@/lib/payment-terms";
import { invoiceBalance, invoiceDisplayStatus, invoicePaid, invoiceTitle } from "@/lib/invoices";
import { money } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { businessDateString, formatCalendarDate, formatDateTime } from "@/lib/time";
import { getConnection } from "@/lib/qbo";
import { customerLinked } from "@/lib/qbo-invoices";
import { totalsFooter, totalsFor } from "@/lib/totals";
import { invoiceStatusLabel } from "@/lib/work-status";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LineItemForm } from "@/components/LineItemForm";
import { LineItemsTable } from "@/components/LineItemsTable";
import { MoreMenu } from "@/components/MoreMenu";
import { PricingForm } from "@/components/PricingForm";
import { PrintButton } from "@/components/PrintButton";
import { PrintHeader } from "@/components/PrintHeader";
import { CopiedFromJobber } from "@/components/testing/CopiedFromJobber"; // TESTING
import { isCopiedInvoice } from "@/lib/testing/copied"; // TESTING
import {
  addInvoiceLineItem,
  closeInvoice,
  deleteInvoice,
  deleteInvoiceLineItem,
  deletePayment,
  markInvoiceDraft,
  markInvoiceSent,
  recordPayment,
  reopenInvoice,
  retryQuickBooks,
  updateInvoiceLineItem,
  updateInvoicePricing,
  voidInvoice,
} from "../actions";
import { getAccess, pageLevel } from "@/lib/permissions";
import { allows, isOn } from "@/lib/permission-rules";

const ERRORS: Record<string, string> = {
  payment: "Payment not saved. Enter an amount above zero, a method and a date.",
  future: "Payment not saved. The date can't be in the future.",
  toomuch: "Payment not saved. It's more than what's still owed.",
  payments: "This invoice has payments on it. Delete those first.",
  other: "A job on this invoice already has another one. Void that one first.",
  slot: "This invoice's payment was invoiced again or removed from the job's payment schedule, so it stays void.",
  visits: "A visit on this invoice was invoiced again since, so this invoice stays void.",
  overbilled: "The rest of the job has been billed since, so this invoice would bill too much. It stays void.",
  inqbo: "This invoice is still in QuickBooks. Retry voiding it there first.",
  fromqbo: "This payment came from QuickBooks or Jobber. Delete it there; it will disappear here.",
  qbopayment: "QuickBooks didn't delete the payment, so it was kept here. Try again in a moment.",
};

const day = (value: string | null) => (value ? formatCalendarDate(value, { dateStyle: "medium" }) : null);

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string; pay?: string };
}) {
  const session = await pageLevel("invoices", "view");
  const access = await getAccess(session.userId);
  const mayEdit = allows(access, "invoices", "edit");
  const [invoice, inventoryItems, lowStockThreshold, taxRates, methods, connection, qboSettings] = await Promise.all([
    prisma.invoice
      .findUnique({
        where: { id: params.id },
        include: {
          lineItems: { orderBy: { createdAt: "asc" } },
          payments: { orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }], include: { recorder: true } },
          jobs: { orderBy: { number: "asc" } },
          property: true,
          customer: { include: { contacts: { where: { isPrimary: true }, take: 1 } } },
        },
      })
      .catch(() => null),
    catalogOptions({ withCost: false }),
    getSetting("inventory.lowStockThreshold"),
    getSetting("billing.taxRates"),
    getSetting("billing.paymentMethods"),
    getConnection(),
    getSetting("qbo.invoices"),
  ]);
  if (!invoice) notFound();

  const { customer, property, jobs } = invoice;
  const status = invoiceDisplayStatus(invoice);
  const paid = invoicePaid(invoice);
  const balance = invoiceBalance(invoice);
  const canEdit = mayEdit && !["paid", "bad_debt", "void"].includes(invoice.status);
  const isOwed = mayEdit && (status === "sent" || status === "overdue");
  const canReopen = mayEdit && (invoice.status === "bad_debt" || (invoice.status === "paid" && invoice.payments.length === 0));
  const canPay = isOn(access, "payments") && canEdit && balance > 0;
  const email = customer.email ?? customer.contacts[0]?.email;
  const error = searchParams.error && ERRORS[searchParams.error];
  const copied = await isCopiedInvoice(invoice.id); // TESTING: it's in QuickBooks through Jobber
  const qbo = copied ? { label: null } : quickBooksState(invoice, customer, connection?.realmId ?? null, qboSettings.enabled);
  const paymentError = !copied && invoice.payments.find((p) => p.qboSyncError)?.qboSyncError;
  if (!qbo.problem && paymentError) qbo.problem = `A payment didn't reach QuickBooks: ${paymentError}`;

  return (
    <main>
      <PrintHeader />
      <div className="record-header">
        <span className={statusBadgeClass(status)}>{invoiceStatusLabel(status)}</span>
        <div className="record-actions no-print">
          {canEdit && (
            <Link href={`/invoices/${invoice.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
          )}
          <MoreMenu>
            {invoice.status === "draft" && canPay && (
              <Link href={`/invoices/${invoice.id}?pay=1#payments`} className="row-menu-item">
                Record Payment
              </Link>
            )}
            {mayEdit && (status === "sent" || status === "overdue" || status === "void") && invoice.payments.length === 0 && (
              <form action={markInvoiceDraft.bind(null, invoice.id)}>
                <button type="submit" className="row-menu-item">
                  Mark as Draft
                </button>
              </form>
            )}
            {isOwed && (
              <ConfirmButton
                action={closeInvoice.bind(null, invoice.id, "bad_debt")}
                label="Close as Bad Debt"
                confirmLabel="Close Invoice"
                question={`Close this invoice as bad debt? ${money(balance)} won't be owed any more.`}
                className="row-menu-item"
              />
            )}
            {isOwed && invoice.payments.length === 0 && (
              <ConfirmButton
                action={closeInvoice.bind(null, invoice.id, "paid")}
                label="Close without a Payment"
                confirmLabel="Close Invoice"
                question="Close this invoice without a payment? It counts as paid in full."
                className="row-menu-item"
              />
            )}
            {canReopen && (
              <form action={reopenInvoice.bind(null, invoice.id)}>
                <button type="submit" className="row-menu-item">
                  Reopen Invoice
                </button>
              </form>
            )}
            <PrintButton />
            {canEdit && invoice.status !== "draft" && invoice.payments.length === 0 && (
              <ConfirmButton
                action={voidInvoice.bind(null, invoice.id)}
                label="Void"
                confirmLabel="Void"
                question={invoice.jobs.length ? "Void this invoice? What it was for can then be invoiced again." : "Void this invoice?"}
                className="row-menu-item danger"
              />
            )}
            {allows(access, "invoices", "delete") && invoice.status === "draft" && invoice.payments.length === 0 && (
              <ConfirmButton
                action={deleteInvoice.bind(null, invoice.id)}
                label="Delete"
                question="Delete this draft invoice?"
                className="row-menu-item danger"
              />
            )}
          </MoreMenu>
          {mayEdit && invoice.status === "draft" ? (
            <form action={markInvoiceSent.bind(null, invoice.id)}>
              <button type="submit" className="btn">
                Mark as Sent
              </button>
            </form>
          ) : (
            canPay && (
              <Link href={`/invoices/${invoice.id}?pay=1#payments`} className="btn">
                Record Payment
              </Link>
            )
          )}
        </div>
      </div>
      <h1 className="record-title">
        <span className="record-number">Invoice #{invoice.number}</span>
        {invoiceTitle(invoice)}
      </h1>
      <CopiedFromJobber kind="invoice" id={invoice.id} />

      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      )}
      {qbo.problem && (
        <div className="notice notice-warning no-print" role="alert">
          <span>{qbo.problem}</span>{" "}
          {mayEdit && <form action={retryQuickBooks.bind(null, invoice.id)} style={{ display: "inline" }}>
            <button type="submit" className="btn btn-secondary btn-small">
              Retry
            </button>
          </form>}
        </div>
      )}

      <div className="card detail-grid">
        <div>
          <p className="detail-label">Bill to</p>
          <p>
            <Link href={`/customers/${customer.id}`}>{customer.name}</Link>
          </p>
          {customer.billingAddress && <p>{customer.billingAddress}</p>}
          {customer.phone && <p className="meta">{customer.phone}</p>}
          {email && <p className="meta">{email}</p>}
        </div>
        <div>
          <p className="detail-label">Service address</p>
          {property?.label && <p>{property.label}</p>}
          <p>{property?.address ?? (property?.label ? "" : "—")}</p>
        </div>
        <div>
          <p className="detail-label">Invoice details</p>
          <dl className="detail-list">
            <dt>Issued</dt>
            <dd>{day(invoice.issueDate) ?? "When marked as sent"}</dd>
            <dt>Terms</dt>
            <dd>{termsLabel(invoice)}</dd>
            <dt>Due</dt>
            <dd>{day(invoice.dueDate) ?? "—"}</dd>
            {qbo.label && (
              <>
                <dt>QuickBooks</dt>
                <dd>
                  {qbo.review && access.admin ? <Link href="/invoices/quickbooks-review">{qbo.label}</Link> : qbo.label}
                </dd>
              </>
            )}
            {jobs.length > 0 && (
              <>
                <dt>{jobs.length === 1 ? "Job" : "Jobs"}</dt>
                <dd>
                  {jobs.map((job) => (
                    <div key={job.id}>
                      <Link href={`/jobs/${job.id}`}>
                        #{job.number} {job.title}
                      </Link>
                    </div>
                  ))}
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      <div className="card">
        <p className="section-title">Product / Service</p>
        {invoice.lineItems.length === 0 ? (
          <p className="empty">No line items yet.</p>
        ) : (
          <LineItemsTable
            canEdit={canEdit}
            quantityStep="0.0001"
            items={invoice.lineItems.map((item) => ({
              id: item.id,
              serviceDate: item.serviceDate,
              description: item.description,
              quantity: item.quantity.toNumber(),
              unitPrice: item.unitPrice.toNumber(),
              lineTotal: item.lineTotal.toNumber(),
              taxable: item.taxable,
              update: updateInvoiceLineItem.bind(null, invoice.id, item.id),
              remove: deleteInvoiceLineItem.bind(null, invoice.id, item.id),
            }))}
            footer={[
              ...totalsFooter(totalsFor(invoice.lineItems, invoice), invoice),
              ...(paid > 0 ? [{ label: "Paid", value: money(-paid) }] : []),
              ...(invoice.status === "void" ? [] : [{ label: "Balance due", value: money(balance), strong: true }]),
            ]}
          />
        )}
        {canEdit && (
          <div className="no-print">
            {(invoice.taxAmount !== null || invoice.billedTotal !== null) && (
              <p className="meta">
                The tax and total on this invoice are as they were billed. Changing a line, the discount or the tax works
                them out again.
              </p>
            )}
            <LineItemForm
              key={invoice.lineItems.length}
              action={addInvoiceLineItem.bind(null, invoice.id)}
              inventoryItems={inventoryItems}
              lowStockThreshold={lowStockThreshold}
            />
            <PricingForm
              action={updateInvoicePricing.bind(null, invoice.id)}
              pricing={invoice}
              rates={taxRates.rates}
            />
          </div>
        )}
      </div>

      {invoice.message && (
        <div className="card">
          <p className="section-title">Message</p>
          <p className="pre-line">{invoice.message}</p>
        </div>
      )}

      <div className="card no-print" id="payments">
        <p className="section-title">Payments</p>
        {invoice.payments.length === 0 ? (
          <p className="empty">
            {invoice.status === "paid"
              ? "Marked as paid, without a payment recorded."
              : "No payments yet."}
          </p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Recorded by</th>
                  <th className="num">Amount</th>
                  <th>
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invoice.payments.map((payment) => {
                  const from = copied && !payment.qboPaymentId ? "Jobber" : "QuickBooks"; // TESTING
                  return (
                    <tr key={payment.id}>
                      <td className="nowrap">{day(payment.paidOn)}</td>
                      <td>{payment.method}</td>
                      <td className="cell-text">
                        {payment.reference ?? "—"}
                        {payment.notes && <div className="row-sub">{payment.notes}</div>}
                      </td>
                      <td>{payment.recorder?.fullName ?? from}</td>
                      <td className="num">{money(payment.amount)}</td>
                      <td className="row-actions">
                        {payment.recordedBy && !isOn(access, "payments") ? null : payment.recordedBy ? (
                          <ConfirmButton
                            action={deletePayment.bind(null, invoice.id, payment.id)}
                            label="Delete"
                            question={
                              payment.qboPaymentId
                                ? `Delete this ${money(payment.amount)} payment here and in QuickBooks?`
                                : `Delete this ${money(payment.amount)} payment?`
                            }
                          />
                        ) : (
                          <span className="meta">Change in {from}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {canPay && (
          // Keyed so it opens from the button at the top and closes after saving.
          <details
            className="add-panel"
            key={`${searchParams.pay ?? ""}:${invoice.payments.length}`}
            open={!!searchParams.pay}
          >
            <summary className="btn btn-secondary">Record Payment</summary>
            <form action={recordPayment.bind(null, invoice.id)} className="stack divider-top">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="amount">Amount *</label>
                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={balance}
                    required
                    defaultValue={balance.toFixed(2)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="method">Method *</label>
                  <select id="method" name="method" required>
                    {methods.map((method) => (
                      <option key={method}>{method}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="paidOn">Date *</label>
                  <input
                    id="paidOn"
                    name="paidOn"
                    type="date"
                    required
                    max={businessDateString()}
                    defaultValue={businessDateString()}
                  />
                </div>
                <div className="field">
                  <label htmlFor="reference">Reference</label>
                  <input id="reference" name="reference" maxLength={100} placeholder="Check number, etc." />
                </div>
              </div>
              <div className="field">
                <label htmlFor="notes">Notes</label>
                <input id="notes" name="notes" maxLength={500} />
              </div>
              <div>
                <button type="submit" className="btn">
                  Save Payment
                </button>
              </div>
            </form>
          </details>
        )}
      </div>
    </main>
  );
}

type QboInvoiceFields = {
  status: string;
  qboInvoiceId: string | null;
  qboRealmId: string | null;
  qboSyncError: string | null;
  syncedAt: Date | null;
};

/** What the invoice page says about QuickBooks, and whether to offer Retry. */
function quickBooksState(
  invoice: QboInvoiceFields,
  customer: { qboId: string | null; qboRealmId: string | null },
  realmId: string | null,
  enabled: boolean,
): { label: string | null; review?: boolean; problem?: string } {
  if (invoice.qboSyncError) {
    return { label: "Not up to date", problem: `QuickBooks: ${invoice.qboSyncError}` };
  }
  if (!realmId || !enabled) return { label: null };
  const inQuickBooks = invoice.qboInvoiceId && invoice.qboRealmId === realmId;
  if (invoice.status === "draft") return { label: "Created there when marked as sent" };
  if (invoice.status === "void") return { label: inQuickBooks ? "Not voided there yet" : null };
  if (inQuickBooks) {
    return { label: `In QuickBooks${invoice.syncedAt ? `, updated ${formatDateTime(invoice.syncedAt)}` : ""}` };
  }
  if (!customerLinked(customer, realmId)) return { label: "Waiting for customer review", review: true };
  return { label: "Not in QuickBooks yet", problem: "This invoice hasn't been sent to QuickBooks yet." };
}
