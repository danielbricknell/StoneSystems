import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { canBeChosen } from "@/lib/customers";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { updateServiceRequest } from "../../actions";
import { RequestForm } from "../../RequestForm";

export default async function EditRequestPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  await requirePermissionOrRedirect("edit_jobs", "/service-requests");
  const [request, customers] = await Promise.all([
    prisma.serviceRequest.findUnique({ where: { id: params.id } }).catch(() => null),
    prisma.customer.findMany({
      where: { OR: [canBeChosen(), { serviceRequests: { some: { id: params.id } } }] },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        properties: { orderBy: { createdAt: "asc" }, select: { id: true, label: true, address: true } },
      },
    }),
  ]);
  if (!request) notFound();
  if (request.status === "converted") redirect(`/service-requests/${request.id}`);

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Request</h1>
      </div>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not saved. Enter a title and who it&apos;s for.
        </p>
      )}
      <RequestForm
        customers={customers}
        values={{
          title: request.title,
          description: request.description,
          customerId: request.matchedCustomerId,
          propertyId: request.propertyId,
          customerName: request.customerName,
          customerPhone: request.customerPhone,
          customerEmail: request.customerEmail,
          propertyAddress: request.propertyAddress,
        }}
        action={updateServiceRequest.bind(null, request.id)}
        cancelHref={`/service-requests/${request.id}`}
      />
    </main>
  );
}
