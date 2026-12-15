import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { statusBadgeClass } from "@/lib/format";
import { invoiceBalance, invoiceDisplayStatus, invoicePaid, termsLabel } from "@/lib/invoices";
import { money } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { businessDateString, formatCalendarDate } from "@/lib/time";
import { totalsFooter, totalsFor } from "@/lib/totals";
import { invoiceStatusLabel } from "@/lib/work-status";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LineItemForm } from "@/components/LineItemForm";
import { LineItemsTable } from "@/components/LineItemsTable";
import { MoreMenu } from "@/components/MoreMenu";
import { PricingForm } from "@/components/PricingForm";
import { PrintButton } from "@/components/PrintButton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  addInvoiceLineItem,
  deleteInvoice,
  deleteInvoiceLineItem,
  deletePayment,
  markInvoiceDraft,
  markInvoiceSent,
  recordPayment,
  updateInvoiceLineItem,
  updateInvoicePricing,
  voidInvoice,
} from "../actions";

const ERRORS: Record<string, string> = {
  payment: "Payment not saved. Enter an amount above zero, a method and a date.",
  future: "Payment not saved. The date can't be in the future.",
  toomuch: "Payment not saved. It's more than what's still owed.",
  payments: "This invoice has payments on it. Delete those first.",
  other: "This job already has another invoice. Void that one first.",
};

const day = (value: string | null) => (value ? formatCalendarDate(value, { dateStyle: "medium" }) : null);

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string; pay?: string };
}) {
  await requirePermissionOrRedirect("view_financials", "/");
  const [invoice, inventoryItems, lowStockThreshold, taxRates, methods] = await Promise.all([
    prisma.invoice
      .findUnique({
        where: { id: params.id },
        include: {
          lineItems: { orderBy: { createdAt: "asc" } },
          payments: { orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }], include: { recorder: true } },
          job: {
            include: {
              property: true,
              customer: { include: { contacts: { where: { isPrimary: true }, take: 1 } } },
            },
          },
        },
      })
      .catch(() => null),
    prisma.inventoryItem.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    getSetting("inventory.lowStockThreshold"),
    getSetting("billing.taxRates"),
    getSetting("billing.paymentMethods"),
  ]);
  if (!invoice) notFound();

  const { job } = invoice;
  const { customer, property } = job;
  const status = invoiceDisplayStatus(invoice);
  const paid = invoicePaid(invoice);
  const balance = invoiceBalance(invoice);
  const canEdit = invoice.status !== "paid" && invoice.status !== "void";
  const canPay = canEdit && balance > 0;
  const email = customer.email ?? customer.contacts[0]?.email;
  const error = searchParams.error && ERRORS[searchParams.error];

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
            {(status === "sent" || status === "overdue" || status === "void") && invoice.payments.length === 0 && (
              <form action={markInvoiceDraft.bind(null, invoice.id)}>
                <button type="submit" className="row-menu-item">
                  Mark as Draft
                </button>
              </form>
            )}
            <PrintButton />
            {canEdit && invoice.status !== "draft" && invoice.payments.length === 0 && (
              <ConfirmButton
                action={voidInvoice.bind(null, invoice.id)}
                label="Void"
                confirmLabel="Void"
                question="Void this invoice? The job can then be invoiced again."
                className="row-menu-item danger"
              />
            )}
            {invoice.status === "draft" && invoice.payments.length === 0 && (
              <ConfirmButton
                action={deleteInvoice.bind(null, invoice.id)}
                label="Delete"
                question="Delete this draft invoice?"
                className="row-menu-item danger"
              />
            )}
          </MoreMenu>
          {invoice.status === "draft" ? (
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
        {invoice.subject ?? job.title}
      </h1>

      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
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
          {property.label && <p>{property.label}</p>}
          <p>{property.address ?? (property.label ? "" : "—")}</p>
        </div>
        <div>
          <p className="detail-label">Invoice details</p>
          <dl className="detail-list">
            <dt>Issued</dt>
            <dd>{day(invoice.issueDate) ?? "When marked as sent"}</dd>
            <dt>Terms</dt>
            <dd>{termsLabel(invoice.termsDays)}</dd>
            <dt>Due</dt>
            <dd>{day(invoice.dueDate) ?? "—"}</dd>
            <dt>Job</dt>
            <dd>
              <Link href={`/jobs/${job.id}`}>
                #{job.number} {job.title}
              </Link>
            </dd>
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
            items={invoice.lineItems.map((item) => ({
              id: item.id,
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
            <LineItemForm
              key={invoice.lineItems.length}
              action={addInvoiceLineItem.bind(null, invoice.id)}
              inventoryItems={inventoryItems.map((item) => ({
                id: item.id,
                name: item.name,
                unitPrice: item.unitPrice ? item.unitPrice.toNumber() : null,
                quantityOnHand: item.quantityOnHand ? item.quantityOnHand.toNumber() : null,
              }))}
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
              ? "Marked as paid before payments were recorded here."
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
                {invoice.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="nowrap">{day(payment.paidOn)}</td>
                    <td>{payment.method}</td>
                    <td className="cell-text">
                      {payment.reference ?? "—"}
                      {payment.notes && <div className="row-sub">{payment.notes}</div>}
                    </td>
                    <td>{payment.recorder.fullName}</td>
                    <td className="num">{money(payment.amount)}</td>
                    <td className="row-actions">
                      <ConfirmButton
                        action={deletePayment.bind(null, invoice.id, payment.id)}
                        label="Delete"
                        question={`Delete this ${money(payment.amount)} payment?`}
                      />
                    </td>
                  </tr>
                ))}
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
