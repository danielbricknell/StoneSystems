"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { JobType, Prisma, ServiceRequestStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { str } from "@/lib/form-data";
import { defaultTax } from "@/lib/pricing";

function refreshRequest(requestId: string) {
  revalidatePath(`/service-requests/${requestId}`);
  revalidatePath("/service-requests");
  revalidatePath("/customers", "layout");
  revalidatePath("/");
}

async function requireOpenRequest(requestId: string, tx: Prisma.TransactionClient = prisma) {
  // Holds the request while it's being converted, so a double click can't do it twice.
  await tx.$queryRaw`SELECT 1 FROM service_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
  const request = await tx.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
  if (request.convertedJobId || request.convertedQuoteId) throw new Error("This request has already been converted");
  return request;
}

export async function markServiceRequestReviewed(requestId: string) {
  await requirePermission("edit_jobs");
  await requireOpenRequest(requestId);

  await prisma.serviceRequest.update({
    where: { id: requestId },
    data: { status: ServiceRequestStatus.reviewed },
  });

  refreshRequest(requestId);
}

export async function markServiceRequestSpam(requestId: string) {
  await requirePermission("edit_jobs");
  await requireOpenRequest(requestId);

  await prisma.serviceRequest.update({
    where: { id: requestId },
    data: { status: ServiceRequestStatus.spam },
  });

  refreshRequest(requestId);
}

// ---- New and Edit ---------------------------------------------------------------

/** Reads the form. An existing customer's details are copied, so the request shows them as they were. */
async function readRequest(formData: FormData) {
  const description = str(formData, "description");
  const title = str(formData, "title");
  const customerId = str(formData, "customerId");
  const propertyId = str(formData, "propertyId");

  if (!customerId) {
    const customerName = str(formData, "customerName");
    if (!customerName || !title) return null;
    return {
      title,
      description,
      matchedCustomerId: null,
      propertyId: null,
      customerName,
      customerEmail: str(formData, "customerEmail"),
      customerPhone: str(formData, "customerPhone"),
      propertyAddress: str(formData, "propertyAddress"),
    };
  }
  if (!title) return null;
  const customer = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    include: { properties: { where: { id: propertyId ?? undefined } } },
  });
  const property = propertyId ? customer.properties[0] : undefined;
  if (propertyId && !property) throw new Error("That property belongs to another customer");
  return {
    title,
    description,
    matchedCustomerId: customer.id,
    propertyId: property?.id ?? null,
    customerName: customer.name,
    customerEmail: customer.email,
    customerPhone: customer.phone,
    propertyAddress: property?.address ?? property?.label ?? null,
  };
}

// A request taken by phone or in person.
export async function createServiceRequest(formData: FormData) {
  const session = await requirePermission("edit_jobs");
  const data = await readRequest(formData);
  if (!data) redirect("/service-requests/new?error=1");
  const request = await prisma.serviceRequest.create({
    data: { ...data, source: "office", createdBy: session.userId, receivedAt: new Date() },
  });
  refreshRequest(request.id);
  redirect(`/service-requests/${request.id}`);
}

export async function updateServiceRequest(requestId: string, formData: FormData) {
  await requirePermission("edit_jobs");
  const request = await requireOpenRequest(requestId);
  const data = await readRequest(formData);
  if (!data) redirect(`/service-requests/${request.id}/edit?error=1`);
  await prisma.serviceRequest.update({ where: { id: requestId }, data });
  refreshRequest(requestId);
  redirect(`/service-requests/${requestId}`);
}

// ---- Turning a request into work ------------------------------------------------

type RequestRow = Prisma.ServiceRequestGetPayload<object>;

// The customer and property chosen on the form, made from the request's own
// details when "create new" was picked.
async function customerAndProperty(tx: Prisma.TransactionClient, request: RequestRow, formData: FormData) {
  let customerId = str(formData, "customerId");
  if (!customerId) {
    const customer = await tx.customer.create({
      data: {
        name: request.customerName ?? "Unknown customer",
        email: request.customerEmail,
        phone: request.customerPhone,
      },
    });
    customerId = customer.id;
  }
  const propertyId = str(formData, "propertyId");
  if (propertyId) {
    const property = await tx.property.findFirst({ where: { id: propertyId, customerId } });
    if (!property) throw new Error("That property belongs to another customer");
    return { customerId, propertyId };
  }
  const property = await tx.property.create({ data: { customerId, address: request.propertyAddress } });
  return { customerId, propertyId: property.id };
}

export async function convertServiceRequest(requestId: string, formData: FormData) {
  await requirePermission("edit_jobs");
  const title = str(formData, "title");
  const type = str(formData, "type") as JobType | null;
  if (!title || !type) throw new Error("Title and type are required");
  const tax = await defaultTax();

  const job = await prisma.$transaction(async (tx) => {
    const request = await requireOpenRequest(requestId, tx);
    const { customerId, propertyId } = await customerAndProperty(tx, request, formData);
    const newJob = await tx.job.create({
      data: { customerId, propertyId, title, type, description: request.description, ...tax },
    });
    await tx.serviceRequest.update({
      where: { id: requestId },
      data: { status: "converted", matchedCustomerId: customerId, propertyId, convertedJobId: newJob.id },
    });
    return newJob;
  });

  refreshRequest(requestId);
  revalidatePath("/jobs");
  redirect(`/jobs/${job.id}`);
}

export async function convertServiceRequestToQuote(requestId: string, formData: FormData) {
  const session = await requirePermission("view_financials");
  const title = str(formData, "title");
  if (!title) throw new Error("A title is required");
  const tax = await defaultTax();

  const quote = await prisma.$transaction(async (tx) => {
    const request = await requireOpenRequest(requestId, tx);
    const { customerId, propertyId } = await customerAndProperty(tx, request, formData);
    const newQuote = await tx.quote.create({
      data: { customerId, propertyId, title, notes: request.description, createdBy: session.userId, total: 0, ...tax },
    });
    await tx.serviceRequest.update({
      where: { id: requestId },
      data: { status: "converted", matchedCustomerId: customerId, propertyId, convertedQuoteId: newQuote.id },
    });
    return newQuote;
  });

  refreshRequest(requestId);
  revalidatePath("/quotes");
  redirect(`/quotes/${quote.id}`);
}
