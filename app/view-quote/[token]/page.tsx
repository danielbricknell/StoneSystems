import type { Metadata } from "next";
import { PrintButton } from "@/components/PrintButton";
import { getSession } from "@/lib/auth";
import { companyLines } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { customerMayAnswer, customerMaySee, quoteHasExpired } from "@/lib/quote-link";
import { getSetting } from "@/lib/settings";
import { formatDate, formatDateTime } from "@/lib/time";
import { toNumber } from "@/lib/totals";
import { answerQuote } from "./actions";
import { QuoteAnswer } from "./QuoteAnswer";

export const dynamic = "force-dynamic";

// The link is as good as a key: keep it out of search engines and other sites.
export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getSetting("company.details");
  return { title: `Quote from ${name}`, description: "", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

// What the customer opens from the email. No sign-in, so only what's on the
// quote itself: nothing internal such as costs.
export default async function ViewQuotePage({ params }: { params: { token: string } }) {
  const [quote, company, rules, session] = await Promise.all([
    prisma.quote.findUnique({
      where: { publicToken: params.token },
      include: {
        customer: { select: { name: true } },
        property: { select: { label: true, address: true } },
        lineItems: { orderBy: { createdAt: "asc" } },
        responses: { where: { kind: "approved" }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    getSetting("company.details"),
    getSetting("quotes.approval"),
    getSession(),
  ]);

  if (!quote || !customerMaySee(quote)) {
    return (
      <main>
        <div className="page-header">
          <h1>This quote isn&apos;t available</h1>
        </div>
        <div className="card">
          <p>It may be being updated. Please contact {company.name}{company.phone && ` at ${company.phone}`} with any questions.</p>
        </div>
      </main>
    );
  }
  // Someone from the team looking at it doesn't count.
  if (!session) await prisma.quote.updateMany({ where: { id: quote.id }, data: { viewedAt: new Date() } });

  const approval = quote.responses[0];
  const approved = quote.status === "accepted" || quote.status === "converted";
  return (
    <main>
      <div className="page-header">
        <h1>
          Quote #{quote.number}
          {quote.title && `: ${quote.title}`}
        </h1>
        <PrintButton className="btn btn-secondary no-print" />
      </div>
      {approved && (
        <p className="notice notice-success" role="status">
          {approval
            ? `Approved on ${formatDateTime(approval.createdAt)}${approval.name ? ` by ${approval.name}` : ""}. Thank you.`
            : "This quote has been approved. Thank you."}
        </p>
      )}
      {!approved && quoteHasExpired(quote) && (
        <p className="notice notice-warning">This quote expired on {formatDate(quote.expiresAt!)}. Please contact us for a new one.</p>
      )}
      <div className="card detail-grid">
        <div>
          <p className="detail-label">From</p>
          {companyLines(company).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <div>
          <p className="detail-label">For</p>
          <p>{quote.customer.name}</p>
          {quote.property?.label && <p>{quote.property.label}</p>}
          {quote.property?.address && <p>{quote.property.address}</p>}
        </div>
        <div>
          <p className="detail-label">Quote details</p>
          <dl className="detail-list">
            <dt>Sent</dt>
            <dd>{quote.sentAt ? formatDate(quote.sentAt) : "—"}</dd>
            {quote.expiresAt && (
              <>
                <dt>Expires</dt>
                <dd>{formatDate(quote.expiresAt)}</dd>
              </>
            )}
          </dl>
        </div>
      </div>
      <QuoteAnswer
        answer={answerQuote.bind(null, params.token)}
        open={customerMayAnswer(quote)}
        rules={rules}
        notes={quote.notes}
        lines={quote.lineItems.map((line) => ({
          id: line.id,
          description: line.description,
          quantity: toNumber(line.quantity),
          unitPrice: toNumber(line.unitPrice),
          lineTotal: toNumber(line.lineTotal),
          taxable: line.taxable,
          optional: line.optional,
          selected: line.selected,
        }))}
        pricing={{
          discountType: quote.discountType,
          discountValue: toNumber(quote.discountValue),
          taxName: quote.taxName,
          taxRate: toNumber(quote.taxRate),
          taxParts: quote.taxParts.map((part) => toNumber(part)),
          taxAmount: quote.taxAmount === null ? null : toNumber(quote.taxAmount),
        }}
      />
    </main>
  );
}
