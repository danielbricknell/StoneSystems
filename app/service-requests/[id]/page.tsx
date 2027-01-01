import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { canBeChosen } from "@/lib/customers";
import { MoreMenu } from "@/components/MoreMenu";
import { statusBadgeClass } from "@/lib/format";
import { WITH_TEAM, teamNames, visitWhen } from "@/lib/visits";
import { assessmentStatus, requestListStatus, requestStatusOf, visitStatusLabel } from "@/lib/work-status";
import { WITH_WORK, onRequest, requestTitle } from "@/lib/time-work";
import { clockInOnRequest } from "../../time/actions";
import { LaborCard } from "../../time/LaborCard";
import { archiveServiceRequest, setAssessmentDone } from "../actions";
import { ConvertServiceRequestForm } from "./ConvertServiceRequestForm";
import { formatDateTime } from "@/lib/time";
import { can, getAccess, has, pageLevel } from "@/lib/permissions";
import { allows } from "@/lib/permission-rules";
import { CopiedFromJobber } from "@/components/testing/CopiedFromJobber"; // TESTING

const SOURCES = { email: "Email", web_form: "Website form", office: "Entered by the office" } as const;

export default async function ServiceRequestDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { timer?: string };
}) {
  const session = await pageLevel("requests", "view");
  const [request, customers, canQuote, canEdit, canSchedule, seesCosts, openEntry] = await Promise.all([
    prisma.serviceRequest.findUnique({
      where: { id: params.id },
      include: { matchedCustomer: true, convertedJob: true, convertedQuote: true, creator: true, assessment: { include: WITH_TEAM }, timeEntries: { orderBy: { clockIn: "desc" }, include: { user: true } } },
    }),
    prisma.customer.findMany({
      where: { OR: [canBeChosen(), { serviceRequests: { some: { id: params.id } } }] },
      orderBy: { name: "asc" },
      include: { properties: { orderBy: { createdAt: "asc" } } },
    }),
    can(session.userId, "quotes", "edit"),
    can(session.userId, "requests", "edit"),
    can(session.userId, "schedule", "edit_all"),
    has(session.userId, "jobCosting"),
    prisma.timeEntry.findFirst({ where: { userId: session.userId, clockOut: null }, include: WITH_WORK }),
  ]);

  if (!request) notFound();

  const isOpen = request.status !== "converted" && request.status !== "archived";
  const status = requestStatusOf(requestListStatus(request));
  const { assessment } = request;
  // As in Jobber, a completed assessment is reopened before it's timed again.
  const canClockIn = isOpen && assessment !== null && !assessment.completedAt;
  const access = await getAccess(session.userId);
  const canComplete =
    canSchedule || (allows(access, "schedule", "complete_own") && assessment?.team.some((member) => member.userId === session.userId));
  const canConvert = canEdit && (canQuote || allows(access, "jobs", "edit"));
  const fullInfo = allows(access, "customers", "view");

  return (
    <main>
      <div className="record-header">
        <span className={status.badge}>{status.label}</span>
        {isOpen && canEdit && (
          <div className="record-actions">
            <Link href={`/service-requests/${request.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
            <MoreMenu>
              <form action={archiveServiceRequest.bind(null, request.id, true)}>
                <button type="submit" className="row-menu-item">
                  Archive
                </button>
              </form>
            </MoreMenu>
          </div>
        )}
        {request.status === "archived" && canEdit && (
          <form action={archiveServiceRequest.bind(null, request.id, false)}>
            <button type="submit" className="btn btn-secondary">
              Unarchive
            </button>
          </form>
        )}
      </div>
      <h1 className="record-title">
        <span className="record-number">Request</span>
        {requestTitle(request)}
      </h1>
      <CopiedFromJobber kind="request" id={request.id} />

      <div className="card detail-grid">
        <div>
          <p className="detail-label">Customer</p>
          <p>
            {request.matchedCustomer && !fullInfo ? (
              request.matchedCustomer.name
            ) : request.matchedCustomer ? (
              <Link href={`/customers/${request.matchedCustomer.id}`}>{request.matchedCustomer.name}</Link>
            ) : (
              (request.customerName ?? "—")
            )}
          </p>
          {fullInfo && request.customerPhone && (
            <p>
              <a href={`tel:${request.customerPhone}`}>{request.customerPhone}</a>
            </p>
          )}
          {fullInfo && request.customerEmail && (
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
            {assessment && (
              <>
                <dt>Assessment</dt>
                <dd>{visitWhen(assessment)}</dd>
              </>
            )}
            {request.convertedQuote && allows(access, "quotes", "view") && (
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

      {assessment && (
        <div className="card stack">
          <p className="section-title">On-site assessment</p>
          <dl className="detail-list">
            <dt>Status</dt>
            <dd>
              <span className={statusBadgeClass(assessmentStatus(assessment))}>
                {visitStatusLabel(assessmentStatus(assessment))}
              </span>
            </dd>
            <dt>Schedule</dt>
            <dd>{visitWhen(assessment)}</dd>
            <dt>Team</dt>
            <dd>{teamNames(assessment.team)}</dd>
            <dt>Instructions</dt>
            <dd className="pre-line">{assessment.instructions ?? "—"}</dd>
          </dl>
          {isOpen && canComplete && (
            <form action={setAssessmentDone.bind(null, request.id, !assessment.completedAt)}>
              <button type="submit" className={assessment.completedAt ? "btn btn-secondary" : "btn"}>
                {assessment.completedAt ? "Mark Incomplete" : "Complete Assessment"}
              </button>
            </form>
          )}
        </div>
      )}

      {(canClockIn || request.timeEntries.length > 0) && (
        <LaborCard
          work={onRequest(request.id)}
          entries={request.timeEntries}
          openEntry={openEntry}
          clockIn={canClockIn ? clockInOnRequest.bind(null, request.id) : undefined}
          showCost={seesCosts}
          justStopped={searchParams.timer === "general"}
        />
      )}

      {isOpen && canConvert && (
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
            canJob={allows(access, "jobs", "edit")}
          />
        </div>
      )}
    </main>
  );
}
