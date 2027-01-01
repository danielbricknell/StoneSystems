import Link from "next/link";
import { WITH_TEAM, teamNames, visitStartLines } from "@/lib/visits";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { money } from "@/lib/money";
import { invoiceBalance, invoiceDisplayStatus, invoiceIsOwed, invoicePaid, invoiceTitle } from "@/lib/invoices";
import { termsFor, termsLabel } from "@/lib/payment-terms";
import { getSetting } from "@/lib/settings";
import { totalsFor } from "@/lib/totals";
import { VisitDate } from "@/components/DateWithTime";
import { formatDate, formatDateTime } from "@/lib/time";
import {
  JOB_STATUS_TONES,
  CUSTOMER_STATUSES,
  customerStatus,
  invoiceStatusLabel,
  jobListDate,
  jobListStatus,
  jobStatusLabel,
  quoteStatusLabel,
  visitIsLate, visitIsUnscheduled,
  visitIsOpen,
  requestListStatus,
  requestStatusOf,
} from "@/lib/work-status";
import { TaxRateField } from "@/components/TaxRateField";
import { ConfirmButton } from "@/components/ConfirmButton";
import { MoreMenu } from "@/components/MoreMenu";
import { addContact, addProperty, archiveCustomer, deleteCustomer } from "../actions";
import { ContactFields } from "../ContactFields";
import { OPEN_REMINDERS } from "@/lib/recurring-billing";
import { getAccess, pageLevel } from "@/lib/permissions";
import { allows, isOn } from "@/lib/permission-rules";
import { CopiedFromJobber } from "@/components/testing/CopiedFromJobber"; // TESTING

const WORK_TABS = [
  { key: "", label: "All" },
  { key: "requests", label: "Requests" },
  { key: "quotes", label: "Quotes" },
  { key: "jobs", label: "Jobs" },
  { key: "invoices", label: "Invoices" },
] as const;

type WorkRow = {
  key: string;
  kind: string;
  title: string;
  href: string;
  date: Date | null;
  status: string;
  badge: string;
  amount: number | null;
};

// Laid out like a client in Jobber: details, properties, contacts and a work
// overview on the left; balance and notes on the right.
export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { work?: string };
}) {
  const session = await pageLevel("customers", "view");
  const access = await getAccess(session.userId);
  const seesPrices = isOn(access, "pricing");
  const sees = (kind: string) => kind === "" || allows(access, kind as "requests" | "quotes" | "jobs" | "invoices", "view");
  const canCreate = (kind: string) => allows(access, kind as "requests" | "quotes" | "jobs" | "invoices", "edit");
  const canEdit = allows(access, "customers", "edit");
  const invoiceSettings = await getSetting("billing.invoices");
  const customer = await prisma.customer
    .findUnique({
      where: { id: params.id },
      include: {
        properties: { orderBy: { createdAt: "asc" } },
        contacts: {
          orderBy: { createdAt: "asc" },
          include: { contactProperties: { include: { property: true } } },
        },
        serviceRequests: { orderBy: { receivedAt: "desc" }, include: { assessment: true } },
        quotes: { orderBy: { createdAt: "desc" } },
        invoices: { orderBy: { createdAt: "desc" }, include: { payments: true, jobs: true } },
        jobs: {
          orderBy: { createdAt: "desc" },
          include: {
            lineItems: true,
            appointments: { orderBy: { startTime: "asc" }, include: WITH_TEAM },
            invoiceReminders: OPEN_REMINDERS,
          },
        },
      },
    })
    .catch(() => null);
  if (!customer) notFound();

  const status = customerStatus(customer, customer.jobs.length);
  const { invoices } = customer;
  const paid = invoices.reduce((sum, invoice) => sum + invoicePaid(invoice), 0);
  const owed = invoices
    .filter((invoice) => invoiceIsOwed(invoice))
    .reduce((sum, invoice) => sum + invoiceBalance(invoice), 0);

  const work: WorkRow[] = [
    ...customer.serviceRequests.map((r) => {
      const requestStatus = requestStatusOf(requestListStatus(r));
      return {
      key: r.id,
      kind: "requests",
      title: `Request: ${(r.title ?? r.description ?? "No details").slice(0, 80)}`,
      href: `/service-requests/${r.id}`,
      date: r.receivedAt,
      status: requestStatus.label,
      badge: requestStatus.badge,
      amount: null,
      };
    }),
    ...(sees("quotes")
      ? customer.quotes.map((quote) => ({
          key: quote.id,
          kind: "quotes",
          title: `Quote #${quote.number}: ${quote.title ?? customer.name}`,
          href: `/quotes/${quote.id}`,
          date: quote.createdAt,
          status: quoteStatusLabel(quote.status),
          badge: statusBadgeClass(quote.status),
          amount: quote.total?.toNumber() ?? 0,
        }))
      : []),
    ...customer.jobs.map((job) => {
      const jobStatus = jobListStatus(job);
      return {
        key: job.id,
        kind: "jobs",
        title: `Job #${job.number}: ${job.title}`,
        href: `/jobs/${job.id}`,
        date: jobListDate(job),
        status: jobStatusLabel(jobStatus),
        badge: JOB_STATUS_TONES[jobStatus],
        amount: seesPrices ? totalsFor(job.lineItems, job).total : null,
      };
    }),
    ...(sees("invoices")
      ? invoices.map((invoice) => ({
          key: invoice.id,
          kind: "invoices",
          title: `Invoice #${invoice.number}: ${invoiceTitle(invoice)}`,
          href: `/invoices/${invoice.id}`,
          date: invoice.createdAt,
          status: invoiceStatusLabel(invoiceDisplayStatus(invoice)),
          badge: statusBadgeClass(invoiceDisplayStatus(invoice)),
          amount: invoice.total?.toNumber() ?? 0,
        }))
      : []),
  ];
  const tab = WORK_TABS.some((t) => t.key === searchParams.work) ? searchParams.work! : "";
  const workShown = work.filter((row) => sees(row.kind)).filter((row) => !tab || row.kind === tab);

  // What's coming up first, then the most recent past visits.
  const visits = customer.jobs.flatMap((job) => job.appointments.map((visit) => ({ visit, job })));
  const timeOf = ({ visit }: (typeof visits)[number]) => visit.startTime?.getTime() ?? 0; // no date yet: on top
  const openVisits = visits
    .filter(({ visit }) => visitIsOpen(visit))
    .sort((a, b) => timeOf(a) - timeOf(b));
  const pastVisits = visits
    .filter(({ visit }) => !visitIsOpen(visit))
    .sort((a, b) => timeOf(b) - timeOf(a));
  const schedule = [...openVisits, ...pastVisits].slice(0, 10);

  const canDelete = customer.jobs.length + customer.quotes.length + customer.serviceRequests.length === 0;

  return (
    <main>
      <div className="record-header">
        <span className={CUSTOMER_STATUSES[status].badge}>{CUSTOMER_STATUSES[status].label}</span>
        <div className="record-actions no-print">
          {canEdit && (
          <Link href={`/customers/${customer.id}/edit`} className="btn btn-secondary">
            Edit
          </Link>
          )}
          {canEdit && <MoreMenu>
            {canEdit && (
            <form action={archiveCustomer.bind(null, customer.id, !customer.archivedAt)}>
              <button type="submit" className="row-menu-item">
                {customer.archivedAt ? "Unarchive" : "Archive"}
              </button>
            </form>
            )}
            {canDelete && allows(access, "customers", "delete") && (
              <ConfirmButton
                action={deleteCustomer.bind(null, customer.id)}
                label="Delete"
                question={`Delete ${customer.name}?`}
                className="row-menu-item danger"
              />
            )}
          </MoreMenu>}
          {!customer.archivedAt && ["requests", "quotes", "jobs", "invoices"].some((kind) => canCreate(kind)) && <MoreMenu label="Create">
            {canCreate("requests") && (
            <Link href={`/service-requests/new?customer=${customer.id}`} className="row-menu-item">
              Request
            </Link>
            )}
            {allows(access, "quotes", "edit") && (
              <Link href={`/quotes/new?customer=${customer.id}`} className="row-menu-item">
                Quote
              </Link>
            )}
            {canCreate("jobs") && (
            <Link href={`/jobs/new?customer=${customer.id}`} className="row-menu-item">
              Job
            </Link>
            )}
            {allows(access, "invoices", "edit") && (
              <Link href={`/invoices/new?customer=${customer.id}`} className="row-menu-item">
                Invoice
              </Link>
            )}
          </MoreMenu>}
        </div>
      </div>
      <h1 className="record-title">{customer.name}</h1>
      <CopiedFromJobber kind="customer" id={customer.id} />

      <div className="record-layout">
        <div>
          <div className="card detail-grid">
            <div>
              <p className="detail-label">Main phone</p>
              <p>{customer.phone ? <a href={`tel:${customer.phone}`}>{customer.phone}</a> : "—"}</p>
            </div>
            <div>
              <p className="detail-label">Main email</p>
              <p>{customer.email ? <a href={`mailto:${customer.email}`}>{customer.email}</a> : "—"}</p>
            </div>
            <div>
              <p className="detail-label">Billing address</p>
              <p>{customer.billingAddress ?? "—"}</p>
            </div>
            {sees("invoices") && (
              <div>
                <p className="detail-label">Payment terms</p>
                <p>{termsLabel(termsFor(customer, invoiceSettings))}</p>
              </div>
            )}
            {customer.qboName && (
              <div>
                <p className="detail-label">Name in QuickBooks</p>
                <p>{customer.qboName}</p>
              </div>
            )}
          </div>

          <div className="card">
            <p className="section-title">Properties</p>
            {customer.properties.length === 0 ? (
              <p className="empty">No properties yet.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Property</th>
                      <th>Property notes</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {customer.properties.map((property) => (
                      <tr key={property.id}>
                        <td className="cell-text">
                          {property.label && <strong>{property.label}</strong>}
                          {property.address && (
                            <div>
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.address)}`}
                                target="_blank"
                                rel="noreferrer"
                                title="Open in Google Maps"
                              >
                                {property.address}
                              </a>
                            </div>
                          )}
                          {!property.label && !property.address && "—"}
                        </td>
                        <td className="cell-text">{property.accessNotes ?? "—"}</td>
                        <td className="row-actions">
                          {canEdit && (
                          <Link
                            href={`/customers/${customer.id}/properties/${property.id}`}
                            className="btn-text"
                            aria-label={`Edit ${property.label ?? property.address ?? "property"}`}
                          >
                            Edit
                          </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canEdit && (
            <details className="add-panel" key={`p${customer.properties.length}`}>
              <summary className="btn btn-secondary">New Property</summary>
              <form action={addProperty.bind(null, customer.id)} className="stack divider-top">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="label">Property name</label>
                    <input id="label" name="label" placeholder="Main Office" />
                  </div>
                  <div className="field">
                    <label htmlFor="address">Address</label>
                    <input id="address" name="address" required />
                  </div>
                  <div className="field">
                    <label htmlFor="accessNotes">Property notes</label>
                    <input id="accessNotes" name="accessNotes" placeholder="Gate code, parking, etc." />
                  </div>
                  <TaxRateField />
                </div>
                <div>
                  <button type="submit" className="btn">
                    Save Property
                  </button>
                </div>
              </form>
            </details>
            )}
          </div>

          <div className="card">
            <p className="section-title">Contacts</p>
            {customer.contacts.length === 0 ? (
              <p className="empty">Add contacts to keep track of everyone you communicate with.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Properties</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {customer.contacts.map((contact) => (
                      <tr key={contact.id}>
                        <td>
                          {contact.name} {contact.isPrimary && <span className="badge">Billing</span>}
                          {contact.role && <div className="row-sub">{contact.role}</div>}
                        </td>
                        <td className="nowrap">{contact.phone ?? "—"}</td>
                        <td>{contact.email ?? "—"}</td>
                        <td className="cell-text">
                          {contact.contactProperties.length === 0
                            ? "All properties"
                            : contact.contactProperties
                                .map((cp) => cp.property.label ?? cp.property.address ?? "Unlabeled")
                                .join(", ")}
                        </td>
                        <td className="row-actions">
                          {canEdit && (
                          <Link
                            href={`/customers/${customer.id}/contacts/${contact.id}`}
                            className="btn-text"
                            aria-label={`Edit ${contact.name}`}
                          >
                            Edit
                          </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canEdit && (
            <details className="add-panel" key={`c${customer.contacts.length}`}>
              <summary className="btn btn-secondary">Add Contact</summary>
              <form action={addContact.bind(null, customer.id)} className="stack divider-top">
                <ContactFields properties={customer.properties} />
                <div>
                  <button type="submit" className="btn">
                    Save Contact
                  </button>
                </div>
              </form>
            </details>
            )}
          </div>

          <div className="card">
            <p className="section-title">Work overview</p>
            <nav className="tab-bar" aria-label="Work overview">
              {WORK_TABS.filter((t) => sees(t.key)).map((t) => (
                <Link
                  key={t.key}
                  href={t.key ? `/customers/${customer.id}?work=${t.key}` : `/customers/${customer.id}`}
                  scroll={false}
                  className={`tab-link${t.key === tab ? " tab-link-active" : ""}`}
                  aria-current={t.key === tab ? "page" : undefined}
                >
                  {t.label}
                </Link>
              ))}
            </nav>
            {workShown.length === 0 ? (
              <p className="empty">Nothing here yet.</p>
            ) : (
              <div className="table-scroll">
                <table className="table-clickable">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Date</th>
                      <th>Status</th>
                      {seesPrices && <th className="num">Amount</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {workShown.map((row) => (
                      <tr key={row.key}>
                        <td className="cell-text">
                          <Link href={row.href} className="row-link">
                            {row.title}
                          </Link>
                        </td>
                        <td className="nowrap">{row.date ? formatDate(row.date) : "—"}</td>
                        <td>
                          <span className={row.badge}>{row.status}</span>
                        </td>
                        {seesPrices && <td className="num">{row.amount === null ? "—" : money(row.amount)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <p className="section-title">Customer schedule</p>
            {schedule.length === 0 ? (
              <p className="empty">No visits booked.</p>
            ) : (
              <div className="table-scroll">
                <table className="table-clickable">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Visit</th>
                      <th>Assigned</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schedule.map(({ visit, job }) => (
                      <tr key={visit.id}>
                        <td className="nowrap"><VisitDate lines={visitStartLines(visit)} /></td>
                        <td className="cell-text">
                          <Link href={`/jobs/${job.id}`} className="row-link">
                            {job.title}
                          </Link>
                        </td>
                        <td className="cell-text">{teamNames(visit.team)}</td>
                        <td>
                          {visitIsLate(visit) ? (
                            <span className="badge badge-danger">Overdue</span>
                          ) : visitIsUnscheduled(visit) ? (
                            <span className="badge badge-warning">Unscheduled</span>
                          ) : (
                            <span className={statusBadgeClass(visit.status)}>
                              {visit.status === "done" ? "Completed" : formatEnum(visit.status)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <aside>
          {sees("invoices") && (
            <div className="card">
              <p className="section-title">Overview</p>
              <p className="side-figure">
                <strong>{money(paid)}</strong>
                <span className="meta">Lifetime value (payments received)</span>
              </p>
              <p className="side-figure">
                <strong>{money(owed)}</strong>
                <span className="meta">Current balance</span>
              </p>
            </div>
          )}
          {allows(access, "notes", "view") && (
          <div className="card">
            <p className="section-title">Notes</p>
            {customer.notes ? <p className="pre-line">{customer.notes}</p> : <p className="empty">No notes yet.</p>}
            {canEdit && (
            <Link href={`/customers/${customer.id}/edit`} className="btn btn-secondary btn-small">
              Edit notes
            </Link>
            )}
          </div>
          )}
        </aside>
      </div>
    </main>
  );
}
