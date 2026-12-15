import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { BILLING_LIMITS } from "@/lib/settings";
import { updateInvoice } from "../../actions";

export default async function EditInvoicePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  await requirePermissionOrRedirect("view_financials", "/");
  const invoice = await prisma.invoice.findUnique({ where: { id: params.id } }).catch(() => null);
  if (!invoice) notFound();
  if (invoice.status === "paid" || invoice.status === "void") redirect(`/invoices/${invoice.id}`);
  const isDraft = invoice.status === "draft";

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Invoice #{invoice.number}</h1>
      </div>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. Check the issue date and the number of days until payment is due.
        </p>
      )}
      <form action={updateInvoice.bind(null, invoice.id)}>
        <div className="card stack">
          <div className="field">
            <label htmlFor="subject">Subject</label>
            <input id="subject" name="subject" maxLength={200} defaultValue={invoice.subject ?? ""} />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="issueDate">Issue date{isDraft ? "" : " *"}</label>
              <input
                id="issueDate"
                name="issueDate"
                type="date"
                required={!isDraft}
                defaultValue={invoice.issueDate ?? ""}
              />
              {isDraft && <span className="meta">Leave empty to use the day it&apos;s marked as sent.</span>}
            </div>
            <div className="field">
              <label htmlFor="termsDays">Payment due (days after issue)</label>
              <input
                id="termsDays"
                name="termsDays"
                type="number"
                step="1"
                min={BILLING_LIMITS.termsDays.min}
                max={BILLING_LIMITS.termsDays.max}
                defaultValue={invoice.termsDays ?? ""}
              />
              <span className="meta">0 means due on receipt. Leave empty for no due date.</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="message">Message to the customer</label>
            <textarea id="message" name="message" rows={4} maxLength={2000} defaultValue={invoice.message ?? ""} />
          </div>
        </div>
        <div className="form-footer">
          <Link href={`/invoices/${invoice.id}`} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Invoice
          </button>
        </div>
      </form>
    </main>
  );
}
