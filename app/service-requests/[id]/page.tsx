import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { MoreMenu } from "@/components/MoreMenu";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { markServiceRequestReviewed, markServiceRequestSpam } from "../actions";
import { ConvertServiceRequestForm } from "./ConvertServiceRequestForm";
import { formatDateTime } from "@/lib/time";
import { CopiedFromJobber } from "@/components/testing/CopiedFromJobber"; // TESTING

const SOURCES = { email: "Email", web_form: "Website form", office: "Entered by the office" } as const;

export default async function ServiceRequestDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await requireSession();
  const [request, customers, canQuote] = await Promise.all([
    prisma.serviceRequest.findUnique({
      where: { id: params.id },
      include: { matchedCustomer: true, convertedJob: true, convertedQuote: true, creator: true },
    }),
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      include: { properties: { orderBy: { createdAt: "asc" } } },
    }),
    hasPermission(session.userId, "view_financials"),
  ]);

  if (!request) notFound();

  const markReviewed = markServiceRequestReviewed.bind(null, request.id);
  const markSpam = markServiceRequestSpam.bind(null, request.id);
  const isOpen = request.status !== "converted" && request.status !== "spam";

  return (
    <main>
      <div className="record-header">
        <span className={statusBadgeClass(request.status)}>{formatEnum(request.status)}</span>
        {isOpen && (
          <div className="record-actions">
            <Link href={`/service-requests/${request.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
            <MoreMenu>
              {request.status === "new" && (
                <form action={markReviewed}>
                  <button type="submit" className="row-menu-item">
                    Mark as Reviewed
                  </button>
                </form>
              )}
              <form action={markSpam}>
                <button type="submit" className="row-menu-item danger">
                  Mark as Spam
                </button>
              </form>
            </MoreMenu>
          </div>
        )}
        {request.status === "spam" && (
          <form action={markReviewed}>
            <button type="submit" className="btn btn-secondary">
              Not Spam
            </button>
          </form>
        )}
      </div>
      <h1 className="record-title">
        <span className="record-number">Request</span>
        {request.title ?? `Request from ${request.customerName ?? "someone"}`}
      </h1>
      <CopiedFromJobber kind="request" id={request.id} />

      <div className="card detail-grid">
        <div>
          <p className="detail-label">Customer</p>
          <p>
            {request.matchedCustomer ? (
              <Link href={`/customers/${request.matchedCustomer.id}`}>{request.matchedCustomer.name}</Link>
            ) : (
              (request.customerName ?? "—")
            )}
          </p>
          {request.customerPhone && (
            <p>
              <a href={`tel:${request.customerPhone}`}>{request.customerPhone}</a>
            </p>
          )}
          {request.customerEmail && (
            <p>
              <a href={`mailto:${request.customerEmail}`}>{request.customerEmail}</a>
            </p>
          )}
        </div>
        <div>
          <p className="detail-label">Property address</p>
          <p>{request.propertyAddress ?? "—"}</p>
        </div>
        <div>
          <p className="detail-label">Request details</p>
          <dl className="detail-list">
            <dt>Requested</dt>
            <dd>{formatDateTime(request.receivedAt)}</dd>
            <dt>Source</dt>
            <dd>
              {SOURCES[request.source]}
              {request.creator && ` (${request.creator.fullName})`}
            </dd>
            {request.convertedQuote && (
              <>
                <dt>Quote</dt>
                <dd>
                  <Link href={`/quotes/${request.convertedQuote.id}`}>
                    #{request.convertedQuote.number} {request.convertedQuote.title}
                  </Link>
                </dd>
              </>
            )}
            {request.convertedJob && (
              <>
                <dt>Job</dt>
                <dd>
                  <Link href={`/jobs/${request.convertedJob.id}`}>
                    #{request.convertedJob.number} {request.convertedJob.title}
                  </Link>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      {request.description && (
        <div className="card">
          <p className="section-title">Details</p>
          <p className="pre-line">{request.description}</p>
        </div>
      )}

      {isOpen && (
        <div className="card">
          <p className="section-title">Convert to a quote or job</p>
          <ConvertServiceRequestForm
            requestId={request.id}
            customers={customers.map((customer) => ({
              id: customer.id,
              name: customer.name,
              properties: customer.properties.map((property) => ({
                id: property.id,
                label: property.label,
                address: property.address,
              })),
            }))}
            defaultCustomerName={request.customerName ?? "New customer"}
            defaultPropertyAddress={request.propertyAddress ?? ""}
            defaultTitle={request.title ?? (request.description ?? "Service call").slice(0, 80)}
            customerId={request.matchedCustomerId}
            propertyId={request.propertyId}
            canQuote={canQuote}
          />
        </div>
      )}
    </main>
  );
}
