import Link from "next/link";
import { notFound } from "next/navigation";
import type { QuoteStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { catalogOptions } from "@/lib/bundles";
import { statusBadgeClass } from "@/lib/format";
import { money } from "@/lib/money";
import { countedLines, totalsFooter, totalsFor } from "@/lib/totals";
import { quoteStatusLabel } from "@/lib/work-status";
import { getSetting } from "@/lib/settings";
import { DateWithTime } from "@/components/DateWithTime";
import { formatDate, formatDateTime } from "@/lib/time";
import { LineItemForm } from "@/components/LineItemForm";
import { LineItemsTable } from "@/components/LineItemsTable";
import { MoreMenu } from "@/components/MoreMenu";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PricingForm } from "@/components/PricingForm";
import { PrintButton } from "@/components/PrintButton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  addQuoteLineItem,
  convertQuoteToJob,
  createSimilarQuote,
  deleteQuote,
  deleteQuoteLineItem,
  markQuote,
  updateQuoteLineItem,
  updateQuotePricing,
} from "../actions";
import { getAccess, pageLevel } from "@/lib/permissions";
import { allows, isOn } from "@/lib/permission-rules";
import { CopiedFromJobber } from "@/components/testing/CopiedFromJobber"; // TESTING

const MARK_AS: { status: QuoteStatus; label: string }[] = [
  { status: "sent", label: "Mark as Awaiting Response" },
  { status: "changes_requested", label: "Mark as Changes Requested" },
  { status: "accepted", label: "Mark as Approved" },
  { status: "expired", label: "Mark as Archived" },
];

const EMAIL_KINDS: Record<string, string> = { quote: "Quote", quote_approved: "Approval confirmation", quote_notice: "Notice to the team" };
const EMAIL_STATUS: Record<string, { label: string; badge: string }> = {
  sent: { label: "Sent", badge: "badge badge-success" },
  failed: { label: "Not sent", badge: "badge badge-danger" },
  sending: { label: "Sending", badge: "badge badge-info" },
};

export default async function QuoteDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { emailed?: string };
}) {
  const session = await pageLevel("quotes", "view");
  const access = await getAccess(session.userId);
  const mayEdit = allows(access, "quotes", "edit");
  const seesCosts = isOn(access, "jobCosting");

  const [quote, inventoryOptions, lowStockThreshold, taxRates, emailing] = await Promise.all([
    prisma.quote
      .findUnique({
        where: { id: params.id },
        include: {
          customer: { include: { contacts: { where: { isPrimary: true }, take: 1 } } },
          property: true,
          creator: true,
          lineItems: { orderBy: { createdAt: "asc" } },
          job: true,
          serviceRequest: true,
          responses: { orderBy: { createdAt: "desc" } },
          emails: { orderBy: { createdAt: "desc" }, include: { sentBy: { select: { fullName: true } } } },
        },
      })
      .catch(() => null),
    catalogOptions({ withCost: seesCosts }),
    getSetting("inventory.lowStockThreshold"),
    getSetting("billing.taxRates"),
    getSetting("email.sending"),
  ]);
  if (!quote) notFound();

  const isOpen = mayEdit && quote.status !== "converted";
  const canConvert = allows(access, "jobs", "edit") && quote.status !== "converted" && !quote.jobId && !!quote.propertyId;
  const canEmail = isOpen && emailing.mode !== "off";
  // The one button that moves the quote along, as at the top of Jobber's page.
  const next: { status: QuoteStatus; label: string } | null =
    !mayEdit
      ? null
      : quote.status === "draft"
      ? { status: "sent", label: "Mark as Sent" }
      : quote.status === "sent" || quote.status === "changes_requested"
        ? { status: "accepted", label: "Mark as Approved" }
        : null;
  const email = quote.customer.email ?? quote.customer.contacts[0]?.email;

  return (
    <main>
      <PrintHeader />
      <div className="record-header">
        <span className={statusBadgeClass(quote.status)}>{quoteStatusLabel(quote.status)}</span>
        <div className="record-actions no-print">
          {isOpen && (
            <Link href={`/quotes/${quote.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
          )}
          <MoreMenu>
            {canConvert && (
              <form action={convertQuoteToJob.bind(null, quote.id)}>
                <button type="submit" className="row-menu-item">
                  Convert to Job
                </button>
              </form>
            )}
            {mayEdit && (
              <form action={createSimilarQuote.bind(null, quote.id)}>
                <button type="submit" className="row-menu-item">
                  Create Similar Quote
                </button>
              </form>
            )}
            {canEmail && (
              <Link href={`/quotes/${quote.id}/email`} className="row-menu-item">
                Send as Email
              </Link>
            )}
            {isOpen &&
              MARK_AS.filter((option) => option.status !== quote.status).map((option) => (
                <form key={option.status} action={markQuote.bind(null, quote.id, option.status)}>
                  <button type="submit" className="row-menu-item">
                    {option.label}
                  </button>
                </form>
              ))}
            <PrintButton />
            {isOpen && allows(access, "quotes", "delete") && (
              <ConfirmButton
                action={deleteQuote.bind(null, quote.id)}
                label="Delete"
                question="Delete this quote?"
                className="row-menu-item danger"
              />
            )}
          </MoreMenu>
          {canEmail && quote.status === "draft" ? (
            <Link href={`/quotes/${quote.id}/email`} className="btn">
              Send as Email
            </Link>
          ) : next && (
            <form action={markQuote.bind(null, quote.id, next.status)}>
              <button type="submit" className="btn">
                {next.label}
              </button>
            </form>
          )}
          {quote.status === "accepted" && canConvert && (
            <form action={convertQuoteToJob.bind(null, quote.id)}>
              <button type="submit" className="btn">
                Convert to Job
              </button>
            </form>
          )}
        </div>
      </div>
      <h1 className="record-title">
        <span className="record-number">Quote #{quote.number}</span>
        {quote.title ?? `Quote for ${quote.customer.name}`}
      </h1>
      <CopiedFromJobber kind="quote" id={quote.id} />
      {searchParams.emailed && (
        <p className="notice notice-success no-print" role="status">
          Quote emailed.
        </p>
      )}
      {quote.responses.map((response) => (
        <p key={response.id} className="notice notice-info pre-line">
          {response.kind === "approved"
            ? `Approved by the customer on ${formatDateTime(response.createdAt)} for ${money(response.total)}${response.name ? `, signed by ${response.name}` : ""}.`
            : `The customer requested changes on ${formatDateTime(response.createdAt)}:\n${response.message}`}
          {response.kind === "approved" && response.total && quote.total && !response.total.equals(quote.total) && ` The quote has changed since: it's now ${money(quote.total)}.`}
        </p>
      ))}

      {isOpen && !quote.propertyId && (
        <p className="notice notice-info no-print">
          Add a property before converting this quote to a job.{" "}
          <Link href={`/quotes/${quote.id}/edit`}>Edit quote</Link>
        </p>
      )}

      <div className="card detail-grid">
        <div>
          <p className="detail-label">Customer</p>
          <p>
            <Link href={`/customers/${quote.customer.id}`}>{quote.customer.name}</Link>
          </p>
          {quote.customer.phone && <p className="meta">{quote.customer.phone}</p>}
          {email && <p className="meta">{email}</p>}
        </div>
        <div>
          <p className="detail-label">Property address</p>
          {quote.property ? (
            <>
              {quote.property.label && <p>{quote.property.label}</p>}
              {quote.property.address && <p>{quote.property.address}</p>}
            </>
          ) : (
            <p>—</p>
          )}
        </div>
        <div>
          <p className="detail-label">Quote details</p>
          <dl className="detail-list">
            <dt>Created</dt>
            <dd>{formatDate(quote.createdAt)}</dd>
            <dt>Created by</dt>
            <dd>{quote.creator.fullName}</dd>
            <dt>Sent</dt>
            <dd>{quote.sentAt ? formatDate(quote.sentAt) : "—"}</dd>
            {quote.viewedAt && (
              <>
                <dt className="no-print">Viewed</dt>
                <dd className="no-print">{formatDateTime(quote.viewedAt)}</dd>
              </>
            )}
            <dt>Expires</dt>
            <dd>{quote.expiresAt ? formatDate(quote.expiresAt) : "—"}</dd>
            {quote.job && (
              <>
                <dt>Job</dt>
                <dd>
                  <Link href={`/jobs/${quote.job.id}`}>
                    #{quote.job.number} {quote.job.title}
                  </Link>
                </dd>
              </>
            )}
            {quote.serviceRequest && (
              <>
                <dt className="no-print">Request</dt>
                <dd className="no-print">
                  <Link href={`/service-requests/${quote.serviceRequest.id}`}>
                    {quote.serviceRequest.title ?? "Open request"}
                  </Link>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      <div className="card">
        <p className="section-title">Product / Service</p>
        {quote.lineItems.length === 0 ? (
          <p className="empty">No line items yet.</p>
        ) : (
          <LineItemsTable
            canEdit={isOpen}
            items={quote.lineItems.map((item) => ({
              id: item.id,
              description: item.description,
              quantity: item.quantity.toNumber(),
              unitPrice: item.unitPrice.toNumber(),
              lineTotal: item.lineTotal.toNumber(),
              taxable: item.taxable,
              unitCost: seesCosts ? (item.unitCost?.toNumber() ?? null) : undefined,
              option: { optional: item.optional, selected: item.selected },
              update: updateQuoteLineItem.bind(null, quote.id, item.id),
              remove: deleteQuoteLineItem.bind(null, quote.id, item.id),
            }))}
            footer={totalsFooter(totalsFor(countedLines(quote.lineItems), quote), quote)}
          />
        )}

        {isOpen && (
          <div className="no-print">
            <LineItemForm
              key={quote.lineItems.length}
              action={addQuoteLineItem.bind(null, quote.id)}
              inventoryItems={inventoryOptions}
              lowStockThreshold={lowStockThreshold}
              showCost={seesCosts}
              canBeOptional
            />
            <PricingForm
              action={updateQuotePricing.bind(null, quote.id)}
              pricing={quote}
              rates={taxRates.rates}
            />
          </div>
        )}
      </div>

      {quote.notes && (
        <div className="card">
          <p className="section-title">Notes</p>
          <p className="pre-line">{quote.notes}</p>
        </div>
      )}

      {quote.emails.length > 0 && (
        <div className="card no-print">
          <p className="section-title">Emails</p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Email</th>
                  <th>To</th>
                  <th>Sent by</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {quote.emails.map((sent) => (
                  <tr key={sent.id}>
                    <td className="nowrap"><DateWithTime at={sent.createdAt} /></td>
                    <td className="cell-text">
                      {/* The shared name lets only one be open at a time. */}
                      <details name="quote-emails">
                        <summary>
                          <strong>{EMAIL_KINDS[sent.kind] ?? sent.kind}:</strong> {sent.subject}
                        </summary>
                        <p className="pre-line">{sent.message}</p>
                      </details>
                    </td>
                    <td className="cell-text">{[...sent.to, ...sent.cc].join(", ")}</td>
                    <td className="nowrap">{sent.sentBy?.fullName ?? "Automatic"}</td>
                    <td className="cell-text">
                      <span className={EMAIL_STATUS[sent.status]?.badge ?? "badge"}>{EMAIL_STATUS[sent.status]?.label ?? sent.status}</span>
                      {sent.error && <div className="row-sub">{sent.error}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
