// What's been paid and is still owed on an invoice, and the status to show.
// Worked out from its payments and due date, never stored.

import { businessDateString } from "./time";
import { toNumber } from "./totals";

type Num = number | { toNumber(): number } | null;
export type InvoiceLike = {
  status: string;
  total: Num;
  dueDate: string | null;
  payments: { amount: Num }[];
};

const round = (n: number) => Math.round(n * 100) / 100;

/** Invoices marked paid before payments were recorded count as paid in full. */
export function invoicePaid(invoice: InvoiceLike): number {
  if (invoice.status === "void") return 0;
  if (invoice.status === "paid" && invoice.payments.length === 0) return toNumber(invoice.total);
  return round(invoice.payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0));
}

export function invoiceBalance(invoice: InvoiceLike): number {
  return invoice.status === "void" ? 0 : round(toNumber(invoice.total) - invoicePaid(invoice));
}

export type InvoiceDisplayStatus = "draft" | "sent" | "overdue" | "paid" | "void";

/** "overdue" comes from the due date; older invoices without one keep what was set by hand. */
export function invoiceDisplayStatus(invoice: InvoiceLike, today = businessDateString()): InvoiceDisplayStatus {
  if (invoice.status !== "sent" && invoice.status !== "overdue") return invoice.status as InvoiceDisplayStatus;
  if (!invoice.dueDate) return invoice.status;
  return invoice.dueDate < today ? "overdue" : "sent";
}

/** Sent and not paid off yet: what counts towards a customer's balance. */
export function invoiceIsOwed(invoice: InvoiceLike): boolean {
  return invoice.status === "sent" || invoice.status === "overdue";
}

/** "Net 30", "Due on receipt" or "—". */
export function termsLabel(days: number | null): string {
  return days === null ? "—" : days === 0 ? "Due on receipt" : `Net ${days}`;
}
