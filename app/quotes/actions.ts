"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma, QuoteStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { dateOrNull, str } from "@/lib/form-data";
import { lineItemCost, lineItemData, lineItemOption, newLineItemsData } from "@/lib/line-items";
import { pricingOf, readPricing, taxAfterMove, taxFor } from "@/lib/pricing";
import { countedLines, totalsFor } from "@/lib/totals";

function refreshQuote(quoteId: string) {
  revalidatePath(`/quotes/${quoteId}`);
  revalidatePath("/quotes");
  revalidatePath("/customers", "layout");
}

// The property has to be one of the customer's own.
async function ownProperty(customerId: string, propertyId: string | null) {
  if (!propertyId) return null;
  const property = await prisma.property.findFirst({ where: { id: propertyId, customerId } });
  if (!property) throw new Error("That property belongs to another customer");
  return property.id;
}

// A converted quote is the record of what was agreed, so it stays as it was.
async function requireOpenQuote(quoteId: string) {
  const quote = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } });
  if (quote.status === QuoteStatus.converted) throw new Error("This quote has already been converted to a job");
  return quote;
}

// After its lines, discount or tax changed: a tax that was copied no longer fits.
async function updateTotal(tx: Prisma.TransactionClient, quoteId: string) {
  const quote = await tx.quote.update({ where: { id: quoteId }, data: { taxAmount: null }, include: { lineItems: true } });
  await tx.quote.update({ where: { id: quoteId }, data: { total: totalsFor(countedLines(quote.lineItems), quote).total } });
}

export async function createQuote(formData: FormData) {
  const session = await requirePermission("view_financials");

  const customerId = str(formData, "customerId");
  if (!customerId) throw new Error("Customer is required");

  const propertyId = await ownProperty(customerId, str(formData, "propertyId"));
  const quote = await prisma.quote.create({
    data: {
      customerId,
      title: str(formData, "title"),
      propertyId,
      notes: str(formData, "notes"),
      expiresAt: dateOrNull(formData, "expiresAt"),
      createdBy: session.userId,
      total: 0,
      ...(await taxFor(propertyId)),
    },
  });

  refreshQuote(quote.id);
  redirect(`/quotes/${quote.id}`);
}

export async function updateQuote(quoteId: string, formData: FormData) {
  await requirePermission("view_financials");
  const quote = await requireOpenQuote(quoteId);
  const propertyId = await ownProperty(quote.customerId, str(formData, "propertyId"));
  // Once it's sent the customer knows the total, so only a draft gets the new property's tax.
  const tax = quote.status === QuoteStatus.draft ? await taxAfterMove(quote, propertyId) : {};
  await prisma.$transaction(async (tx) => {
    await tx.quote.update({
      where: { id: quoteId },
      data: { title: str(formData, "title"), propertyId, notes: str(formData, "notes"), expiresAt: dateOrNull(formData, "expiresAt"), ...tax },
    });
    if ("taxRate" in tax) await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
  redirect(`/quotes/${quoteId}`);
}

export async function deleteQuote(quoteId: string) {
  await requirePermission("view_financials");
  await requireOpenQuote(quoteId);
  await prisma.$transaction([
    // The request it came from goes back to how it was before converting.
    prisma.serviceRequest.updateMany({
      where: { convertedQuoteId: quoteId },
      data: { convertedQuoteId: null, status: "new" },
    }),
    prisma.quoteLineItem.deleteMany({ where: { quoteId } }),
    prisma.quote.delete({ where: { id: quoteId } }),
  ]);
  revalidatePath("/service-requests", "layout");
  revalidatePath("/quotes");
  revalidatePath("/customers", "layout");
  redirect("/quotes");
}

// Jobber's "Create Similar Quote": a new draft with the same lines.
export async function createSimilarQuote(quoteId: string) {
  const session = await requirePermission("view_financials");
  const quote = await prisma.quote.findUniqueOrThrow({
    where: { id: quoteId },
    include: { lineItems: { orderBy: { createdAt: "asc" } } },
  });
  const copy = await prisma.quote.create({
    data: {
      customerId: quote.customerId,
      propertyId: quote.propertyId,
      title: quote.title,
      notes: quote.notes,
      createdBy: session.userId,
      total: totalsFor(countedLines(quote.lineItems), pricingOf(quote)).total,
      ...pricingOf(quote),
      lineItems: {
        create: quote.lineItems.map((item) => ({
          inventoryItemId: item.inventoryItemId,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          taxable: item.taxable,
          unitCost: item.unitCost,
          createdAt: item.createdAt, // keeps them in the same order
          optional: item.optional,
          selected: item.selected,
        })),
      },
    },
  });
  refreshQuote(copy.id);
  redirect(`/quotes/${copy.id}`);
}

export async function addQuoteLineItem(quoteId: string, formData: FormData) {
  await requirePermission("view_financials");
  await requireOpenQuote(quoteId);
  const lines = await newLineItemsData(formData);
  const option = lineItemOption(formData);
  await prisma.$transaction(async (tx) => {
    await tx.quoteLineItem.createMany({ data: lines.map((line) => ({ quoteId, ...line, ...option })) });
    await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
}

export async function updateQuoteLineItem(quoteId: string, itemId: string, formData: FormData) {
  await requirePermission("view_financials");
  await requireOpenQuote(quoteId);
  const data = { ...lineItemData(formData), ...lineItemCost(formData), ...lineItemOption(formData) };
  await prisma.$transaction(async (tx) => {
    await tx.quoteLineItem.update({ where: { id: itemId, quoteId }, data });
    await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
}

export async function deleteQuoteLineItem(quoteId: string, itemId: string) {
  await requirePermission("view_financials");
  await requireOpenQuote(quoteId);
  await prisma.$transaction(async (tx) => {
    await tx.quoteLineItem.delete({ where: { id: itemId, quoteId } });
    await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
}

export async function updateQuotePricing(quoteId: string, formData: FormData) {
  await requirePermission("view_financials");
  await requireOpenQuote(quoteId);
  const data = await readPricing(formData);
  await prisma.$transaction(async (tx) => {
    await tx.quote.update({ where: { id: quoteId }, data });
    await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
}

// "Mark as…" in the More menu. Converting has its own action, and as in Jobber
// a quote doesn't go back to draft.
const MARKABLE: QuoteStatus[] = ["sent", "changes_requested", "accepted", "expired"];

export async function markQuote(quoteId: string, status: QuoteStatus) {
  await requirePermission("view_financials");
  if (!MARKABLE.includes(status)) throw new Error("Unknown quote status");
  const quote = await requireOpenQuote(quoteId);
  await prisma.quote.update({
    where: { id: quoteId },
    data: { status, ...(status === "sent" && !quote.sentAt ? { sentAt: new Date() } : {}) },
  });
  refreshQuote(quoteId);
}

export async function convertQuoteToJob(quoteId: string) {
  // Creates a Job + JobLineItems — the same mutation category createJob
  // gates behind edit_jobs, not view_financials (every seeded role sets
  // both the same today, but they're conceptually different permissions).
  await requirePermission("edit_jobs");

  const job = await prisma.$transaction(async (tx) => {
    // Holds the quote until it's converted, so a double click can't make two jobs.
    await tx.$queryRaw`SELECT 1 FROM quotes WHERE id = ${quoteId}::uuid FOR UPDATE`;
    const quote = await tx.quote.findUniqueOrThrow({
      where: { id: quoteId },
      include: { lineItems: { orderBy: { createdAt: "asc" } }, customer: true },
    });
    if (quote.jobId) throw new Error("Quote has already been converted");
    const propertyId = quote.propertyId;
    if (!propertyId) throw new Error("Quote needs a property before it can convert to a job");

    const newJob = await tx.job.create({
      data: {
        customerId: quote.customerId,
        propertyId,
        // Jobber carries the quote's title over to the job.
        title: quote.title ?? `Job for ${quote.customer.name}`,
        ...pricingOf(quote),
        taxAmount: quote.taxAmount,
      },
    });

    // As in Jobber, the chosen optional lines become ordinary ones and the others stay behind.
    const lines = countedLines(quote.lineItems);
    if (lines.length > 0) {
      await tx.jobLineItem.createMany({
        data: lines.map((item) => ({
          jobId: newJob.id,
          inventoryItemId: item.inventoryItemId,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          taxable: item.taxable,
          unitCost: item.unitCost,
          createdAt: item.createdAt, // keeps them in the same order
        })),
      });
    }

    await tx.quote.update({
      where: { id: quoteId },
      data: { status: QuoteStatus.converted, jobId: newJob.id },
    });

    return newJob;
  });

  refreshQuote(quoteId);
  revalidatePath("/jobs");
  redirect(`/jobs/${job.id}`);
}
