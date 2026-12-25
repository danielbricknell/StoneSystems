import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { money } from "@/lib/money";
import { withInvoices } from "@/lib/job-billing";
import { scheduleState } from "@/lib/payment-schedule";
import { totalsFor } from "@/lib/totals";
import { createInvoiceFromForm } from "../actions";

// As in Jobber, an invoice is made from a job: pick which one. Finished jobs
// waiting to be invoiced come first.
export default async function NewInvoicePage({ searchParams }: { searchParams: { customer?: string } }) {
  await requirePermissionOrRedirect("view_financials", "/");
  const active = { status: { not: "void" as const } };
  const found = await prisma.job.findMany({
    // A job billed in parts stays here until its last payment is invoiced.
    where: {
      OR: [{ invoices: { none: active } }, { paymentSchedule: { some: { invoices: { none: active } } } }],
    },
    orderBy: [{ customer: { name: "asc" } }, { number: "desc" }],
    include: {
      customer: true,
      lineItems: true,
      invoices: { where: active, include: { payments: true } },
      paymentSchedule: { orderBy: { position: "asc" } },
    },
  });
  const all = found.map((job) => {
    const total = totalsFor(job.lineItems, job).total;
    const { rows } = scheduleState(total, withInvoices(job.paymentSchedule, job.invoices), job.invoices);
    const next = rows.find((row) => !row.invoice);
    return { ...job, toInvoice: next?.total ?? total, payment: next ? `, ${next.name}` : "" };
  });
  const theirs = all.filter((job) => job.customerId === searchParams.customer);
  const jobs = searchParams.customer ? theirs : all;
  const groups = [
    { label: "Requires invoicing", jobs: jobs.filter((job) => job.status === "completed") },
    { label: "Other jobs", jobs: jobs.filter((job) => job.status !== "completed") },
  ].filter((group) => group.jobs.length > 0);
  const cancelHref = searchParams.customer ? `/customers/${searchParams.customer}` : "/invoices";

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Invoice</h1>
      </div>
      {jobs.length === 0 ? (
        <p className="empty">
          There&apos;s no job left to invoice. <Link href="/jobs/new">New job →</Link>
        </p>
      ) : (
        <form action={createInvoiceFromForm}>
          <div className="card stack">
            <div className="field">
              <label htmlFor="jobId">Job to invoice *</label>
              <select id="jobId" name="jobId" required defaultValue={jobs.length === 1 ? jobs[0]!.id : ""}>
                <option value="">Select a job</option>
                {groups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.jobs.map((job) => (
                      <option key={job.id} value={job.id}>
                        {job.customer.name} – #{job.number} {job.title}
                        {job.payment} ({money(job.toInvoice)})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <span className="meta">The invoice starts as a draft with the job&apos;s line items, discount and tax, or the next
                payment&apos;s share of them.</span>
            </div>
          </div>
          <div className="form-footer">
            <Link href={cancelHref} className="btn btn-secondary">
              Cancel
            </Link>
            <button type="submit" className="btn">
              Create Invoice
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
