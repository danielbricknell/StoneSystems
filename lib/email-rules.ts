// What may be emailed to whom, and how a text becomes an email. No database, so
// it can be used in the browser and tested by itself.

import type { EmailSettings } from "./settings";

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

export type EmailBody = { company: string; message: string; button?: { label: string; url: string }; footer: string[] };

/** The email itself: as a page, and as plain text for programs that only show that. */
export function emailBody({ company, message, button, footer }: EmailBody): { html: string; text: string } {
  const paragraphs = message
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const link = button
    ? `<p style="margin:24px 0"><a href="${escape(button.url)}" style="display:inline-block;padding:12px 24px;border-radius:6px;background:#2569b0;color:#ffffff;font-weight:bold;text-decoration:none">${escape(button.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f3f5f7;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2933"><div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;border-radius:8px"><p style="margin:0 0 24px;font-size:20px;font-weight:bold">${escape(company)}</p>${paragraphs}${link}<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #dde3e8;font-size:13px;color:#5b6770">${footer.map(escape).join("<br>")}</p></div></body></html>`;
  const text = [message, button && `${button.label}: ${button.url}`, footer.join("\n")].filter(Boolean).join("\n\n");
  return { html, text };
}
