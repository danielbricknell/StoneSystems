import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { emailKeySet } from "@/lib/email";
import { sendingBlocked } from "@/lib/email-rules";
import { pageLevel } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { quoteTexts } from "@/lib/quote-emails";
import { getSetting } from "@/lib/settings";
import { emailQuote } from "../../actions";
import { EmailForm } from "./EmailForm";

// Jobber's preview before a quote is sent: what's typed here is only for this email.
export default async function EmailQuotePage({ params }: { params: { id: string } }) {
  const session = await pageLevel("quotes", "edit");
  const [quote, settings, text] = await Promise.all([
    prisma.quote
      .findUnique({
        where: { id: params.id },
        include: { customer: { include: { contacts: { where: { isPrimary: true }, take: 1 } } }, _count: { select: { lineItems: true } } },
      })
      .catch(() => null),
    getSetting("email.sending"),
    getSetting("email.quote"),
  ]);
  if (!quote) notFound();
  if (quote.status === "converted") redirect(`/quotes/${quote.id}`);

  const replyTo = settings.replyTo ?? session.email;
  const blocked = sendingBlocked(settings, emailKeySet());
  return (
    <main>
      <div className="page-header">
        <h1>Email quote #{quote.number}</h1>
      </div>
      {blocked && <p className="notice notice-warning">{blocked}</p>}
      {settings.mode === "test" && (
        <p className="notice notice-info">
          Testing: emails only go to {settings.testAddresses.join(", ") || "the test addresses in Settings → Emails"}.
        </p>
      )}
      {quote._count.lineItems === 0 && <p className="notice notice-warning">This quote has no line items yet.</p>}
      <EmailForm
        send={emailQuote.bind(null, quote.id)}
        attempt={randomUUID()}
        to={quote.customer.email ?? quote.customer.contacts[0]?.email ?? ""}
        from={settings.from}
        replyTo={replyTo}
        blocked={!!blocked}
        {...(await quoteTexts(text, quote, replyTo))}
      >
        <Link href={`/quotes/${quote.id}`} className="btn btn-secondary">
          Cancel
        </Link>
      </EmailForm>
    </main>
  );
}
