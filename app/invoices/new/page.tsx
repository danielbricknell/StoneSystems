import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { canBeChosen } from "@/lib/customers";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { money } from "@/lib/money";
import { withInvoices } from "@/lib/job-billing";
import { scheduleState } from "@/lib/payment-schedule";
import { totalsFor } from "@/lib/totals";
import { JOB_STATUS_TONES, jobListStatus, jobStatusLabel } from "@/lib/work-status";
import { SubmitButton } from "@/components/SubmitButton";
import { createInvoiceFromForm } from "../actions";

const ERRORS: Record<string, string> = {
  customers: "Those jobs belong to different customers. An invoice is for one customer.",
  schedule: "A job billed in parts needs its own invoice. Tick only that job.",
  invoiced: "One of those jobs already has an invoice.",
  tax: "The tax and discounts of those jobs don't fit on one invoice. Invoice them separately.",
};

// As in Jobber: choose the customer, then tick the jobs to invoice, or none
// for an invoice that isn't for a job.
export default async function NewInvoicePage({ searchParams }: { searchParams: { customer?: string; error?: string } }) {
  await requirePermissionOrRedirect("view_financials", "/");
  const customer = searchParams.customer
    ? await prisma.customer
        .findUnique({ where: { id: searchParams.customer }, include: { properties: { orderBy: { createdAt: "asc" } } } })
        .catch(() => null)
    : null;
  return (
    <main className="narrow">
      <div className="page-header">
        <h1>{customer ? `Select jobs to invoice for ${customer.name}` : "New Invoice"}</h1>
      </div>
      {searchParams.error && ERRORS[searchParams.error] && (
        <p className="notice notice-danger" role="alert">
          {ERRORS[searchParams.error]}
        </p>
      )}
      {customer ? <ChooseJobs customer={customer} /> : <ChooseCustomer />}
    </main>
  );
}

async function ChooseCustomer() {
  const customers = await prisma.customer.findMany({ where: canBeChosen(), orderBy: { name: "asc" }, select: { id: true, name: true } });
  if (customers.length === 0) {
    return (
      <p className="empty">
        Add a customer before creating an invoice. <Link href="/customers/new">New customer →</Link>
      </p>
    );
  }
  return (
    <form action="/invoices/new">
      <div className="card stack">
        <div className="field">
          <label htmlFor="customer">Customer *</label>
          <select id="customer" name="customer" required defaultValue="">
            <option value="">Select a customer</option>
            {customers.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-footer">
        <Link href="/invoices" className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn">
          Continue
        </button>
      </div>
    </form>
  );
}

type Chosen = { id: string; properties: { id: string; label: string | null; address: string | null }[] };

async function ChooseJobs({ customer }: { customer: Chosen }) {
  const active = { status: { not: "void" as const } };
  const found = await prisma.job.findMany({
    // A job billed in parts stays here until its last payment is invoiced.
    where: {
      customerId: customer.id,
      status: { notIn: ["invoiced", "closed"] },
      OR: [{ invoices: { none: active } }, { paymentSchedule: { some: { invoices: { none: active } } } }],
    },
    orderBy: { number: "desc" },
    include: {
      property: true,
      lineItems: true,
      appointments: true,
      invoices: { where: active, include: { payments: true } },
      paymentSchedule: { orderBy: { position: "asc" } },
    },
  });
  const jobs = found
    .map((job) => {
      const total = totalsFor(job.lineItems, job).total;
      const { rows } = scheduleState(total, withInvoices(job.paymentSchedule, job.invoices), job.invoices);
      const next = rows.find((row) => !row.invoice);
      return { ...job, total, next, toInvoice: next?.total ?? totalsFor(job.lineItems, { ...job, sharedDiscount: true }).total, listStatus: jobListStatus(job) };
    })
    // Finished jobs waiting to be invoiced come first.
    .sort((a, b) => Number(b.status === "completed") - Number(a.status === "completed"));

  return (
    <form action={createInvoiceFromForm.bind(null, customer.id)}>
      <div className="card stack">
        {jobs.length === 0 ? (
          <p className="empty">There&apos;s no job left to invoice for this customer.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>
                    <span className="visually-hidden">Choose</span>
                  </th>
                  <th>Status</th>
                  <th>Title</th>
                  <th>Address</th>
                  <th className="num">To invoice</th>
                  <th className="num">Job total</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <input type="checkbox" id={`job-${job.id}`} name="jobIds" value={job.id} aria-label={`Job #${job.number}`} />
                    </td>
                    <td>
                      <span className={JOB_STATUS_TONES[job.listStatus]}>{jobStatusLabel(job.listStatus)}</span>
                    </td>
                    <td className="cell-text">
                      <label htmlFor={`job-${job.id}`}>
                        #{job.number} {job.title}
                      </label>
                      {job.next && <div className="row-sub">Next payment: {job.next.name}</div>}
                    </td>
                    <td className="cell-text">{job.property.address ?? job.property.label ?? "—"}</td>
                    <td className="num">{money(job.toInvoice)}</td>
                    <td className="num">{money(job.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="meta">
          The invoice starts as a draft with the ticked jobs&apos; line items, discount and tax. Tick none to start with an
          empty invoice that isn&apos;t for a job.
        </p>
        {customer.properties.length > 0 && (
          <div className="field">
            <label htmlFor="propertyId">Property, for an invoice without a job</label>
            <select id="propertyId" name="propertyId" defaultValue={customer.properties.length === 1 ? customer.properties[0]!.id : ""}>
              <option value="">None</option>
              {customer.properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {[property.label, property.address].filter(Boolean).join(", ") || "No address"}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="form-footer">
        <Link href="/invoices/new" className="btn btn-secondary">
          Back
        </Link>
        <SubmitButton>Create Invoice</SubmitButton>
      </div>
    </form>
  );
}
