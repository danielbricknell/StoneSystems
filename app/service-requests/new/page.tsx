import { prisma } from "@/lib/prisma";
import { canBeChosen } from "@/lib/customers";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { createServiceRequest } from "../actions";
import { RequestForm } from "../RequestForm";
import { assessmentFormData } from "../form-data";

export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: { customer?: string; error?: string };
}) {
  await requirePermissionOrRedirect("edit_jobs", "/service-requests");
  const { team, usual } = await assessmentFormData();
  const customers = await prisma.customer.findMany({
    where: canBeChosen(),
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      properties: { orderBy: { createdAt: "asc" }, select: { id: true, label: true, address: true } },
    },
  });
  const initial = customers.find((customer) => customer.id === searchParams.customer)?.id;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Request</h1>
      </div>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          {searchParams.error === "assessment"
            ? "Not saved. The assessment needs a start, and an end after it."
            : "Not saved. Enter a title and who it's for."}
        </p>
      )}
      <RequestForm
        customers={customers}
        team={team}
        usual={usual}
        initialCustomerId={initial}
        action={createServiceRequest}
        cancelHref={initial ? `/customers/${initial}` : "/service-requests"}
      />
    </main>
  );
}
