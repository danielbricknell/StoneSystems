"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { requireLevel } from "@/lib/permissions";
import { str } from "@/lib/form-data";
import { taxFor } from "@/lib/pricing";
import { teamFrom, visitTimesFrom } from "@/lib/visit-form";

function refreshRequest(requestId: string) {
  revalidatePath(`/service-requests/${requestId}`);
  revalidatePath("/service-requests");
  revalidatePath("/customers", "layout");
  revalidatePath("/schedule");
  revalidatePath("/");
}

async function requireOpenRequest(requestId: string, tx: Prisma.TransactionClient = prisma) {
  // Holds the request while it's being converted, so a double click can't do it twice.
  await tx.$queryRaw`SELECT 1 FROM service_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
  const request = await tx.serviceRequest.findUniqueOrThrow({ where: { id: requestId } });
  if (request.convertedJobId || request.convertedQuoteId) throw new Error("This request has already been converted");
  return request;
}

/** As in Jobber, nobody has to go and look any more once a request is converted or archived. */
async function finishAssessment(tx: Prisma.TransactionClient, requestId: string) {
  await tx.assessment.updateMany({ where: { requestId, completedAt: null }, data: { completedAt: new Date() } });
}

/** Not going ahead (or, with false, looked at again). */
export async function archiveServiceRequest(requestId: string, archived: boolean) {
  await requireLevel("requests", "edit");
  await prisma.$transaction(async (tx) => {
    await requireOpenRequest(requestId, tx);
    await tx.serviceRequest.update({ where: { id: requestId }, data: { status: archived ? "archived" : "new" } });
    if (archived) await finishAssessment(tx, requestId);
  });
  refreshRequest(requestId);
}

// ---- The assessment -------------------------------------------------------------

/** The form's assessment: null without one, "invalid" when its dates aren't right. */
function readAssessment(formData: FormData) {
  if (formData.get("assessment") === null) return null;
  const times = visitTimesFrom(formData);
  if (typeof times === "string") return "invalid" as const;
  return { ...times, instructions: str(formData, "instructions"), team: teamFrom(formData) };
}

// Completes an assessment for everyone on it. The office can complete any; a
// technician only one they're on.
export async function setAssessmentDone(requestId: string, done: boolean) {
  const session = await requireLevel("schedule", "complete_own");
  const assessment = await prisma.assessment.findUniqueOrThrow({ where: { requestId }, include: { team: true } });
  if (!assessment.team.some((member) => member.userId === session.userId)) await requireLevel("schedule", "edit_all");
  await prisma.$transaction(async (tx) => {
    const request = await requireOpenRequest(requestId, tx);
    if (request.status === "archived") throw new Error("This request is archived");
    await tx.assessment.update({ where: { requestId }, data: { completedAt: done ? new Date() : null } });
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
  const session = await requireLevel("requests", "edit");
  const data = await readRequest(formData);
  if (!data) redirect("/service-requests/new?error=1");
  const assessment = readAssessment(formData);
  if (assessment === "invalid") redirect("/service-requests/new?error=assessment");
  const request = await prisma.serviceRequest.create({
    data: {
      ...data,
      source: "office",
      createdBy: session.userId,
      receivedAt: new Date(),
      ...(assessment ? { assessment: { create: assessment } } : {}),
    },
  });
  refreshRequest(request.id);
  redirect(`/service-requests/${request.id}`);
}

export async function updateServiceRequest(requestId: string, formData: FormData) {
  await requireLevel("requests", "edit");
  const request = await requireOpenRequest(requestId);
  const data = await readRequest(formData);
  if (!data) redirect(`/service-requests/${request.id}/edit?error=1`);
  const assessment = readAssessment(formData);
  if (assessment === "invalid") redirect(`/service-requests/${request.id}/edit?error=assessment`);
  await prisma.$transaction(async (tx) => {
    await requireOpenRequest(requestId, tx);
    await tx.serviceRequest.update({ where: { id: requestId }, data });
    if (!assessment) await tx.assessment.deleteMany({ where: { requestId } });
    else {
      await tx.assessment.upsert({
        where: { requestId },
        create: { requestId, ...assessment },
        update: { ...assessment, team: { deleteMany: {}, ...assessment.team } },
      });
    }
  });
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
  await requireLevel("jobs", "edit");
  const title = str(formData, "title");
  if (!title) throw new Error("A title is required");

  const job = await prisma.$transaction(async (tx) => {
    const request = await requireOpenRequest(requestId, tx);
    const { customerId, propertyId } = await customerAndProperty(tx, request, formData);
    const newJob = await tx.job.create({
      data: { customerId, propertyId, title, description: request.description, ...(await taxFor(propertyId, tx)) },
    });
    await tx.serviceRequest.update({
      where: { id: requestId },
      data: { status: "converted", matchedCustomerId: customerId, propertyId, convertedJobId: newJob.id },
    });
    await finishAssessment(tx, requestId);
    return newJob;
  });

  refreshRequest(requestId);
  revalidatePath("/jobs");
  redirect(`/jobs/${job.id}`);
}

export async function convertServiceRequestToQuote(requestId: string, formData: FormData) {
  const session = await requireLevel("quotes", "edit");
  const title = str(formData, "title");
  if (!title) throw new Error("A title is required");

  const quote = await prisma.$transaction(async (tx) => {
    const request = await requireOpenRequest(requestId, tx);
    const { customerId, propertyId } = await customerAndProperty(tx, request, formData);
    const newQuote = await tx.quote.create({
      data: { customerId, propertyId, title, notes: request.description, createdBy: session.userId, total: 0, ...(await taxFor(propertyId, tx)) },
    });
    await tx.serviceRequest.update({
      where: { id: requestId },
      data: { status: "converted", matchedCustomerId: customerId, propertyId, convertedQuoteId: newQuote.id },
    });
    await finishAssessment(tx, requestId);
    return newQuote;
  });

  refreshRequest(requestId);
  revalidatePath("/quotes");
  redirect(`/quotes/${quote.id}`);
}
