// Sends emails through Resend and keeps a record of each one. Server-only.
// Every email goes through sendEmail, which checks Settings → Emails first.

import { Prisma } from "@prisma/client";
import { emailBody, emailProblem } from "./email-rules";
import { prisma } from "./prisma";
import { getSetting, type CompanyDetails } from "./settings";

// RESEND_API_URL is only for trying it out against a stand-in.
const apiUrl = () => process.env.RESEND_API_URL || "https://api.resend.com";
const TIMEOUT_MS = 15_000;

// Opened from someone's inbox, so always the live site's own address.
const logoUrl = () => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return `${host ? `https://${host}` : `http://localhost:${process.env.PORT ?? 3000}`}/email-logo.png`;
};

export const emailKeySet = () => !!process.env.RESEND_API_KEY;

export function companyLines(company: CompanyDetails): string[] {
  const city = [company.city, [company.state, company.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [company.name, [company.street1, company.street2, city].filter(Boolean).join(", "), company.phone, company.website].filter(Boolean);
}

export type Email = {
  id: string; // the same id is never sent twice
  kind: "quote" | "quote_approved" | "quote_notice" | "urgent_need";
  customerId?: string;
  quoteId?: string;
  needIds?: string[]; // the requests it's about, which show how it went
  to: string[];
  cc?: string[];
  replyTo: string | null;
  subject: string;
  heading?: string; // above the message
  message: string;
  button?: { label: string; url: string };
  sentById?: string | null;
};

export type EmailResult = { ok: true } | { ok: false; error: string };

export async function sendEmail(email: Email): Promise<EmailResult> {
  const [settings, company] = await Promise.all([getSetting("email.sending"), getSetting("company.details")]);
  const { id, kind, customerId, quoteId, to, cc = [], replyTo, subject, heading, message, button, sentById = null, needIds = [] } = email;
  const problem = emailProblem(settings, emailKeySet(), [...to, ...cc]);
  const record = { id, kind, customerId, quoteId, to, cc, replyTo, subject, message, sentById };
  const keep = async (how: { status?: string; error?: string }) => {
    await prisma.sentEmail.create({ data: { ...record, ...how } });
    if (needIds.length > 0) await prisma.need.updateMany({ where: { id: { in: needIds } }, data: { alertEmailId: id } });
  };
  if (problem) {
    // Nobody is there to see why an automatic one didn't go, so it's listed.
    if (!sentById) await keep({ status: "failed", error: problem });
    return { ok: false, error: problem };
  }

  try {
    await keep({});
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    // A double click: the first one is doing it or has done it.
    const first = await prisma.sentEmail.findUnique({ where: { id } });
    return first?.status === "failed" ? { ok: false, error: first.error ?? "It wasn't sent." } : { ok: true };
  }

  const { html, text } = emailBody({ company, logoUrl: logoUrl(), heading, message, button });
  const name = company.name.replace(/["\\<>\r\n]/g, "");
  let error: string | null = null;
  let providerId: string | null = null;
  try {
    const res = await fetch(`${apiUrl()}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": id },
      body: JSON.stringify({
        from: `"${name}" <${settings.from}>`,
        to,
        ...(cc.length ? { cc } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject,
        html,
        text,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (res.ok) providerId = answer?.id ?? null;
    else error = `The email service didn't accept it: ${(answer?.message ?? `error ${res.status}`).slice(0, 300)}`;
  } catch (err) {
    console.error("Email not sent:", err);
    error = "The email service didn't answer. It may still have been sent, so check before you try again.";
  }
  await prisma.sentEmail.update({ where: { id }, data: error ? { status: "failed", error } : { status: "sent", providerId } });
  return error ? { ok: false, error } : { ok: true };
}
