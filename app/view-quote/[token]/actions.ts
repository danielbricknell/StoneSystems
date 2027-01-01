"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { str } from "@/lib/form-data";
import { prisma } from "@/lib/prisma";
import { emailAboutResponse } from "@/lib/quote-emails";
import { customerMayAnswer } from "@/lib/quote-link";
import { getSetting } from "@/lib/settings";
import { countedLines, toNumber, totalsFor } from "@/lib/totals";

type State = { error: string | null };

// No sign-in: whoever has the link may answer, as in Jobber.
export async function answerQuote(token: string, _state: State, formData: FormData): Promise<State> {
  const rules = await getSetting("quotes.approval");
  const approved = formData.get("kind") !== "changes";
  const name = str(formData, "name")?.slice(0, 200) ?? null;
  const message = str(formData, "message")?.replace(/\r\n/g, "\n").slice(0, 5000) ?? null;
  if (approved && rules.requireSignature && !name) return { error: "Type your full name to sign." };
  if (!approved && !rules.allowChanges) return { error: "Please contact us about changes." };
  if (!approved && !message) return { error: "Tell us what you'd like changed." };
  const chosen = new Set(formData.getAll("chosen").map(String));

  const result = await prisma.$transaction(async (tx) => {
    // Held, so a double click or someone changing it at the same time can't get in between.
    await tx.$queryRaw`SELECT 1 FROM quotes WHERE public_token = ${token} FOR UPDATE`;
    const quote = await tx.quote.findUnique({ where: { publicToken: token }, include: { lineItems: { orderBy: { createdAt: "asc" } } } });
    if (!quote || !customerMayAnswer(quote)) return { error: "This quote can't be answered any more. Please reload the page." };

    const lines = quote.lineItems.map((line) => ({ ...line, selected: !line.optional || (approved ? chosen.has(line.id) : line.selected) }));
    const moved = lines.filter((line, i) => line.selected !== quote.lineItems[i]!.selected);
    const taxAmount = moved.length > 0 ? null : quote.taxAmount;
    const { total } = totalsFor(countedLines(lines), { ...quote, taxAmount });
    if (approved && total.toFixed(2) !== formData.get("total")) {
      return { error: "This quote was changed while you had it open. Please reload the page and check it again." };
    }

    for (const line of moved) await tx.quoteLineItem.update({ where: { id: line.id }, data: { selected: line.selected } });
    await tx.quote.update({
      where: { id: quote.id },
      data: approved ? { status: "accepted", taxAmount, total } : { status: "changes_requested" },
    });
    const response = await tx.quoteResponse.create({
      data: {
        quoteId: quote.id,
        kind: approved ? "approved" : "changes",
        name: approved ? name : null,
        message: approved ? null : message,
        total,
        lines: lines.map(({ description, quantity, unitPrice, lineTotal, taxable, optional, selected }) => ({
          description, quantity: toNumber(quantity), unitPrice: toNumber(unitPrice), lineTotal: toNumber(lineTotal), taxable, optional, selected,
        })),
      },
    });
    return { error: null, quoteId: quote.id, responseId: response.id };
  });
  if (result.error !== null) return { error: result.error };

  await emailAboutResponse(result.responseId).catch((err) => console.error("Emails about a quote's answer:", err));
  revalidatePath("/quotes", "layout");
  redirect(approved ? `/view-quote/${token}` : "/view-quote/thanks");
}
