import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { TermsField } from "@/components/TermsField";
import { termsValue } from "@/lib/payment-terms";
import { getSetting } from "@/lib/settings";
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
  if (["paid", "bad_debt", "void"].includes(invoice.status)) redirect(`/invoices/${invoice.id}`);
  const { termsChoices } = await getSetting("billing.invoices");
  const isDraft = invoice.status === "draft";

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Invoice #{invoice.number}</h1>
      </div>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. Check the issue date and the payment terms.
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
            <TermsField
              value={invoice}
              choices={termsChoices}
              empty={termsValue(invoice) === "" ? "No due date" : undefined}
            />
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
