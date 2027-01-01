// A customer's own page of a quote (app/view-quote): its link, and when it can
// be opened and answered. Server-only.

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import type { Prisma, QuoteStatus } from "@prisma/client";
import { businessDateString } from "./time";

/** 256 random bits: nobody can guess it. */
export const newQuoteToken = () => randomBytes(32).toString("base64url");

/** On Vercel always the live site's own address; locally the one that's open. */
export function siteUrl(): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : `http://${headers().get("host") ?? "localhost:3000"}`;
}

export const quoteLink = (token: string) => `${siteUrl()}/view-quote/${token}`;

// As in Jobber one that's changed or archived is hidden until it's sent again.
const SHOWN: QuoteStatus[] = ["sent", "accepted", "converted"];

type Shown = { status: QuoteStatus; expiresAt: Date | null };
export const customerMaySee = (quote: Shown) => SHOWN.includes(quote.status);
/** It can be answered up to and including the day it expires. */
export const quoteHasExpired = (quote: Shown, now = new Date()) => !!quote.expiresAt && businessDateString(quote.expiresAt) < businessDateString(now);
export const customerMayAnswer = (quote: Shown) => quote.status === "sent" && !quoteHasExpired(quote);

/** Gives the quote its link if it has none yet; two at once get the same one. */
export async function quoteToken(tx: Prisma.TransactionClient, quoteId: string): Promise<string> {
  await tx.quote.updateMany({ where: { id: quoteId, publicToken: null }, data: { publicToken: newQuoteToken() } });
  return (await tx.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { publicToken: true } })).publicToken!;
}
