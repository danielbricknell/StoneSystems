// The emails that go with a quote: the quote itself, and what follows when the
// customer answers it. Server-only.

import { randomUUID } from "node:crypto";
import { sendEmail } from "./email";
import { fillText } from "./email-rules";
import { money } from "./money";
import { prisma } from "./prisma";
import { quoteLink, siteUrl } from "./quote-link";
import { getSetting, type EmailText } from "./settings";
import { businessDateString, formatCalendarDate } from "./time";

type ForEmail = { number: number; total: Parameters<typeof money>[0]; customer: { name: string } };

export async function quoteTexts(text: EmailText, quote: ForEmail, replyTo: string | null, more: Record<string, string> = {}): Promise<EmailText> {
  const company = await getSetting("company.details");
  const values = {
    CUSTOMER_NAME: quote.customer.name,
    COMPANY_NAME: company.name,
    CURRENT_DATE: formatCalendarDate(businessDateString(), { dateStyle: "medium" }),
    QUOTE_NUMBER: `#${quote.number}`,
    QUOTE_TOTAL: money(quote.total),
    REPLY_EMAIL: replyTo ?? company.email,
    ...more,
  };
  return { subject: fillText(text.subject, values), heading: fillText(text.heading ?? "", values), message: fillText(text.message, values) };
}

/**
 * After the customer approved a quote or asked for changes: tells whoever gets
 * the replies, and thanks the customer for approving. A failure is only kept
 * in the list of emails; the answer itself is already saved.
 */
export async function emailAboutResponse(responseId: string): Promise<void> {
  const response = await prisma.quoteResponse.findUniqueOrThrow({
    where: { id: responseId },
    include: {
      quote: { include: { customer: true, creator: true, emails: { where: { kind: "quote", status: "sent" }, orderBy: { createdAt: "desc" }, take: 1 } } },
    },
  });
  const { quote } = response;
  const last = quote.emails[0];
  const replyTo = last?.replyTo ?? quote.creator.email;
  const base = { customerId: quote.customerId, quoteId: quote.id, replyTo };
  const approved = response.kind === "approved";

  const notice = await quoteTexts(await getSetting("email.quoteNotice"), quote, replyTo, {
    RESPONSE: approved ? "approved" : "requested changes to",
    RESPONSE_DETAILS: approved ? (response.name ? `Signed by ${response.name}.` : "") : response.message ?? "",
  });
  const emails = [
    sendEmail({ ...base, ...notice, id: randomUUID(), kind: "quote_notice", to: [replyTo], replyTo: null, button: { label: "Open Quote", url: `${siteUrl()}/quotes/${quote.id}` } }),
  ];
  if (approved && last && quote.publicToken) {
    const thanks = await quoteTexts(await getSetting("email.quoteApproved"), quote, replyTo);
    emails.push(sendEmail({ ...base, ...thanks, id: randomUUID(), kind: "quote_approved", to: last.to, button: { label: "View Quote", url: quoteLink(quote.publicToken) } }));
  }
  for (const result of await Promise.allSettled(emails)) {
    if (result.status === "rejected") console.error("Email about a quote not sent:", result.reason);
  }
}
