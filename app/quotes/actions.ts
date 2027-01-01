"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma, QuoteStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireLevel } from "@/lib/permissions";
import { dateOrNull, str } from "@/lib/form-data";
import { lineItemCost, lineItemData, lineItemOption, newLineItemsData } from "@/lib/line-items";
import { pricingOf, readPricing, taxAfterMove, taxFor } from "@/lib/pricing";
import { countedLines, totalsFor } from "@/lib/totals";
import { sendEmail } from "@/lib/email";
import { parseAddresses } from "@/lib/email-rules";
import { quoteTexts } from "@/lib/quote-emails";
import { quoteLink, quoteToken } from "@/lib/quote-link";
import { getSetting } from "@/lib/settings";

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
  const quote = await prisma.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { customer: { select: { name: true } } } });
  if (quote.status === QuoteStatus.converted) throw new Error("This quote has already been converted to a job");
  return quote;
}

// After its lines, discount or tax changed: a tax that was copied no longer fits.
async function updateTotal(tx: Prisma.TransactionClient, quoteId: string) {
  const quote = await tx.quote.update({ where: { id: quoteId }, data: { taxAmount: null }, include: { lineItems: true } });
  await tx.quote.update({ where: { id: quoteId }, data: { total: totalsFor(countedLines(quote.lineItems), quote).total } });
}

export async function createQuote(formData: FormData) {
  const session = await requireLevel("quotes", "edit");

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
  await requireLevel("quotes", "edit");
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
  await requireLevel("quotes", "delete");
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
  const session = await requireLevel("quotes", "edit");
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
  await requireLevel("quotes", "edit");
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
  await requireLevel("quotes", "edit");
  await requireOpenQuote(quoteId);
  const data = { ...lineItemData(formData), ...lineItemCost(formData), ...lineItemOption(formData) };
  await prisma.$transaction(async (tx) => {
    await tx.quoteLineItem.update({ where: { id: itemId, quoteId }, data });
    await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
}

export async function deleteQuoteLineItem(quoteId: string, itemId: string) {
  await requireLevel("quotes", "edit");
  await requireOpenQuote(quoteId);
  await prisma.$transaction(async (tx) => {
    await tx.quoteLineItem.delete({ where: { id: itemId, quoteId } });
    await updateTotal(tx, quoteId);
  });
  refreshQuote(quoteId);
}

export async function updateQuotePricing(quoteId: string, formData: FormData) {
  await requireLevel("quotes", "edit");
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
  await requireLevel("quotes", "edit");
  if (!MARKABLE.includes(status)) throw new Error("Unknown quote status");
  const quote = await requireOpenQuote(quoteId);
  await prisma.quote.update({
    where: { id: quoteId },
    data: { status, ...(status === "sent" && !quote.sentAt ? { sentAt: new Date() } : {}) },
  });
  refreshQuote(quoteId);
}

/** `attempt`: the id of the next email, so a double click never sends two. */
export type EmailState = { attempt: string; error: string | null };

export async function emailQuote(quoteId: string, state: EmailState | undefined, formData: FormData): Promise<EmailState> {
  const session = await requireLevel("quotes", "edit");
  // The second click of a double click, after the first one was sent.
  if (!state) redirect(`/quotes/${quoteId}?emailed=1`);
  const failed = (error: string) => ({ attempt: crypto.randomUUID(), error });
  const quote = await requireOpenQuote(quoteId);

  const to = parseAddresses(str(formData, "to") ?? "");
  const cc = parseAddresses(str(formData, "cc") ?? "");
  const subject = str(formData, "subject")?.replace(/\s+/g, " ").slice(0, 200);
  const message = str(formData, "message")?.replace(/\r\n/g, "\n").slice(0, 10_000);
  if (!to?.length || !cc) return failed("Check the email addresses. Put a comma between two addresses.");
  if (!subject || !message) return failed("Add a subject and a message.");

  const { replyTo } = await getSetting("email.sending");
  const { heading } = await quoteTexts(await getSetting("email.quote"), quote, replyTo ?? session.email);
  const token = await prisma.$transaction((tx) => quoteToken(tx, quoteId));
  const result = await sendEmail({
    id: state.attempt,
    kind: "quote",
    customerId: quote.customerId,
    quoteId,
    to,
    cc,
    replyTo: replyTo ?? session.email,
    subject,
    heading,
    message,
    button: { label: "View Quote", url: quoteLink(token) },
    sentById: session.userId,
  });
  if (!result.ok) return failed(result.error);

  // An approved one stays approved when it's sent again.
  await prisma.quote.updateMany({
    where: { id: quoteId, status: { in: ["draft", "changes_requested", "expired"] } },
    data: { status: "sent" },
  });
  await prisma.quote.updateMany({ where: { id: quoteId, sentAt: null }, data: { sentAt: new Date() } });
  refreshQuote(quoteId);
  redirect(`/quotes/${quoteId}?emailed=1`);
}

export async function convertQuoteToJob(quoteId: string) {
  // Creates a Job + JobLineItems — the same mutation category createJob
  // needs editing jobs, not quotes (every seeded role sets
  // both the same today, but they're conceptually different permissions).
  await requireLevel("jobs", "edit");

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
