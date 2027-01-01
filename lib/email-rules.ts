// What may be emailed to whom, and how a text becomes an email. No database, so
// it can be used in the browser and tested by itself.

import type { CompanyDetails, EmailSettings } from "./settings";

const ADDRESS = /^[^\s@<>",;:()[\]\\]+@[^\s@<>",;:()[\]\\]+\.[^\s@<>",;:()[\]\\.]{2,}$/;
const MAX_ADDRESSES = 20;

/** "a@x.com, b@y.com" as a list, without repeats; null if one isn't an address. */
export function parseAddresses(text: string): string[] | null {
  const seen = new Map<string, string>();
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    if (!ADDRESS.test(part) || part.length > 254) return null;
    if (!seen.has(part.toLowerCase())) seen.set(part.toLowerCase(), part);
  }
  return seen.size > MAX_ADDRESSES ? null : [...seen.values()];
}

/** Why nothing can be sent at all, or null. */
export function sendingBlocked(settings: EmailSettings, hasKey: boolean): string | null {
  if (settings.mode === "off") return "Sending emails is turned off in Settings → Emails.";
  if (!settings.from) return "Add the address emails come from in Settings → Emails first.";
  if (!hasKey) return "The email service isn't connected yet.";
  return null;
}

/** Why this email can't be sent, or null. The one check every email has to pass. */
export function emailProblem(settings: EmailSettings, hasKey: boolean, recipients: string[]): string | null {
  const blocked = sendingBlocked(settings, hasKey);
  if (blocked) return blocked;
  if (recipients.length === 0) return "Add an email address to send it to.";
  if (settings.mode === "test") {
    const allowed = new Set(settings.testAddresses.map((a) => a.toLowerCase()));
    const other = recipients.find((a) => !allowed.has(a.toLowerCase()));
    if (other) return `Emails can only go to the test addresses in Settings → Emails for now, and ${other} isn't one.`;
  }
  return null;
}

export const EMAIL_VARIABLES = [
  "CUSTOMER_NAME",
  "COMPANY_NAME",
  "CURRENT_DATE",
  "QUOTE_NUMBER",
  "QUOTE_TOTAL",
  "REPLY_EMAIL",
] as const;

/** Fills in {{NAME}}; one that isn't known stays as typed, so it's noticed. */
export function fillText(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([A-Z_]+)\s*\}\}/g, (whole, name: string) => (Object.hasOwn(values, name) ? values[name]! : whole));
}

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export type EmailBody = {
  company: CompanyDetails;
  logoUrl: string;
  heading?: string;
  message: string;
  button?: { label: string; url: string };
};

/** Under every email, a line each as in Jobber's. */
function contactLines(company: CompanyDetails): { text: string; email?: boolean }[] {
  const city = [company.city, [company.state, company.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [
    { text: company.phone },
    { text: company.email, email: true },
    { text: company.website },
    { text: company.street1 },
    { text: company.street2 },
    { text: city },
  ].filter((line) => line.text);
}

/**
 * The email itself: as a page, and as plain text for programs that only show
 * that. Laid out like Jobber's: logo, heading, message, button, contact details.
 */
export function emailBody({ company, logoUrl, heading, message, button }: EmailBody): { html: string; text: string } {
  const paragraphs = message
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const title = heading ? `<h1 style="margin:0 0 24px;font-size:24px;line-height:1.25;color:#1f3a5f">${escape(heading)}</h1>` : "";
  const link = button
    ? `<p style="margin:24px 0 0"><a href="${escape(button.url)}" style="display:inline-block;padding:12px 24px;border-radius:6px;background:#2569b0;color:#ffffff;font-weight:bold;text-decoration:none">${escape(button.label)}</a></p>`
    : "";
  const contact = contactLines(company);
  const footer = [
    `<strong>${escape(company.name)}</strong>`,
    ...contact.map((line) => (line.email ? `<a href="mailto:${escape(line.text)}" style="color:#2569b0">${escape(line.text)}</a>` : escape(line.text))),
  ].join("<br>");
  // The name shows in the logo's place when pictures are blocked.
  const logo = `<img src="${escape(logoUrl)}" alt="${escape(company.name)}" width="160" style="display:block;width:160px;height:auto;border:0;font-size:20px;font-weight:bold">`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f3f5f7;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2933"><div style="max-width:600px;margin:0 auto;background:#ffffff"><div style="padding:20px 24px;border-bottom:2px solid #dde3e8">${logo}</div><div style="padding:32px 24px">${title}${paragraphs}${link}</div></div><div style="max-width:600px;margin:0 auto"><p style="margin:0;padding:24px;font-size:13px;line-height:1.6;color:#5b6770">${footer}</p></div></body></html>`;
  const text = [heading, message, button && `${button.label}: ${button.url}`, [company.name, ...contact.map((line) => line.text)].join("\n")].filter(Boolean).join("\n\n");
  return { html, text };
}
