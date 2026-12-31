import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { billedAsRecurring } from "@/lib/job-billing";
import { reminderIsOpen, storedBilling, visitIsBilled, visitsTotal } from "@/lib/recurring-billing";
import { visitWhen } from "@/lib/visits";
import { createVisitsInvoice } from "../../../invoices/actions";
import { VisitChoice } from "./VisitChoice";

// As in Jobber: "Select each visit you want to include on the invoice."
export default async function InvoiceVisitsPage({ params, searchParams }: { params: { id: string }; searchParams: { reminder?: string; error?: string } }) {
  await requirePermissionOrRedirect("view_financials", `/jobs/${params.id}`);
  const job = await prisma.job
    .findUnique({
      where: { id: params.id },
      include: {
        customer: { select: { name: true } },
        lineItems: { orderBy: { createdAt: "asc" } },
        paymentSchedule: true,
        appointments: { orderBy: { startTime: "asc" }, include: { invoices: { select: { status: true } } } },
        invoiceReminders: { include: { invoice: { select: { status: true } } } },
      },
    })
    .catch(() => null);
  if (!job) notFound();
  if (!billedAsRecurring(job) || storedBilling(job.billing).type !== "visit") redirect(`/jobs/${job.id}#billing`);

  const reminder = job.invoiceReminders.find((r) => r.id === searchParams.reminder && reminderIsOpen(r));
  const visits = job.appointments.filter((visit) => !visitIsBilled(visit));
  const ticked = visits.filter((visit) => (reminder?.appointmentId ? visit.id === reminder.appointmentId : visit.status === "done"));

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Select visits to invoice</h1>
      </div>
      <p className="meta">
        Job #{job.number} {job.title}, {job.customer.name}
      </p>
      {searchParams.error === "visits" && (
        <p className="notice notice-danger" role="alert">
          Invoice not created. Select at least one visit that isn&apos;t invoiced yet.
        </p>
      )}
      <VisitChoice
        action={createVisitsInvoice.bind(null, job.id, reminder?.id ?? null)}
        cancelHref={`/jobs/${job.id}#billing`}
        visits={visits.map((visit) => ({ id: visit.id, when: visitWhen(visit), done: visit.status === "done" }))}
        ticked={ticked.map((visit) => visit.id)}
        totals={Array.from({ length: visits.length + 1 }, (_, count) => visitsTotal(job.lineItems, job, count))}
      />
    </main>
  );
}
