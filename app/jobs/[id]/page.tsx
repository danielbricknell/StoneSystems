import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import {
  addJobAttachment,
  addJobLineItem,
  addJobNote,
  createSimilarJob,
  deleteJob,
  deleteJobLineItem,
  reopenJob,
  scheduleJob,
  setJobStatus,
  setVisitDone,
  updateJobLineItem,
} from "../actions";
import { clockIn, clockOut } from "../../time/actions";
import { createInvoice, updateInvoiceStatus } from "../../invoices/actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { LineItemsTable } from "@/components/LineItemsTable";
import { MoreMenu } from "@/components/MoreMenu";
import { PrintButton } from "@/components/PrintButton";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { money } from "@/lib/money";
import { JOB_STATUS_TONES, jobListStatus, jobStatusLabel, visitIsLate } from "@/lib/work-status";
import { LineItemForm } from "@/components/LineItemForm";
import { getSetting } from "@/lib/settings";
import { businessDateString, formatDateTime, formatTime } from "@/lib/time";
import { LiveTimer } from "@/components/LiveTimer";

const INVOICE_STATUSES = ["draft", "sent", "paid", "overdue", "void"] as const;

const ATTACHMENT_CATEGORIES = [
  "before_photo",
  "after_photo",
  "signature",
  "document",
] as const;

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".webp"];

const ERRORS: Record<string, string> = {
  "visit-missing": "Visit not added. Pick at least one team member, a start and an end.",
  "visit-times": "Visit not added. It has to end after it starts.",
};

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const session = await requireSession();

  const [job, technicians, openEntry, inventoryItems, canViewFinancials, canEditJobs] =
    await Promise.all([
    prisma.job.findUnique({
      where: { id: params.id },
      include: {
        customer: true,
        property: true,
        lineItems: { orderBy: { createdAt: "asc" } },
        appointments: { orderBy: { startTime: "asc" }, include: { user: true } },
        timeEntries: { orderBy: { clockIn: "desc" }, include: { user: true } },
        invoices: { orderBy: { createdAt: "desc" } },
        notes: { orderBy: { createdAt: "desc" }, include: { user: true } },
        attachments: { orderBy: { createdAt: "desc" }, include: { uploader: true } },
        quotes: true,
      },
    }),
    prisma.user.findMany({
      where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
      orderBy: { fullName: "asc" },
    }),
    prisma.timeEntry.findFirst({
      where: { userId: session.userId, clockOut: null },
      include: { job: true },
    }),
    prisma.inventoryItem.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    hasPermission(session.userId, "view_financials"),
    hasPermission(session.userId, "edit_jobs"),
  ]);

  if (!job) notFound();

  const addLineItemForJob = addJobLineItem.bind(null, job.id);
  const scheduleThisJob = scheduleJob.bind(null, job.id);
  const clockInToThisJob = clockIn.bind(null, job.id);
  const createInvoiceForJob = createInvoice.bind(null, job.id);
  const addNoteForJob = addJobNote.bind(null, job.id);
  const addAttachmentForJob = addJobAttachment.bind(null, job.id);
  const total = job.lineItems.reduce((sum, item) => sum + item.lineTotal.toNumber(), 0);
  const inventoryOptions = inventoryItems.map((item) => ({
    id: item.id,
    name: item.name,
    unitPrice: item.unitPrice ? item.unitPrice.toNumber() : null,
    quantityOnHand: item.quantityOnHand ? item.quantityOnHand.toNumber() : null,
  }));
  const lowStockThreshold = await getSetting("inventory.lowStockThreshold");

  const listStatus = jobListStatus(job);
  const isArchived = listStatus === "archived";
  const canDelete =
    job.timeEntries.length + job.invoices.length + job.attachments.length + job.notes.length === 0;
  const address = job.property.address;

  return (
    <main>
      <div className="record-header">
        <span>
          <span className={JOB_STATUS_TONES[listStatus]}>{jobStatusLabel(listStatus)}</span>{" "}
          {(isArchived || job.status === "in_progress") && (
            <span className={statusBadgeClass(job.status)}>{formatEnum(job.status)}</span>
          )}
        </span>
        {canEditJobs && (
          <div className="record-actions no-print">
            <Link href={`/jobs/${job.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
            <MoreMenu>
              {!isArchived && job.status !== "in_progress" && (
                <form action={setJobStatus.bind(null, job.id, "in_progress")}>
                  <button type="submit" className="row-menu-item">
                    Mark as In Progress
                  </button>
                </form>
              )}
              {job.status !== "closed" && (
                <form action={setJobStatus.bind(null, job.id, "closed")}>
                  <button type="submit" className="row-menu-item">
                    Close Job
                  </button>
                </form>
              )}
              <form action={createSimilarJob.bind(null, job.id)}>
                <button type="submit" className="row-menu-item">
                  Create Similar Job
                </button>
              </form>
              <PrintButton />
              {canDelete && (
                <ConfirmButton
                  action={deleteJob.bind(null, job.id)}
                  label="Delete"
                  question="Delete this job and its visits?"
                  className="row-menu-item danger"
                />
              )}
            </MoreMenu>
            {job.status === "completed" || job.status === "closed" ? (
              <form action={reopenJob.bind(null, job.id)}>
                <button type="submit" className="btn btn-secondary">
                  Reopen Job
                </button>
              </form>
            ) : (
              job.status !== "invoiced" && (
                <form action={setJobStatus.bind(null, job.id, "completed")}>
                  <button type="submit" className="btn">
                    Complete Job
                  </button>
                </form>
              )
            )}
          </div>
        )}
      </div>
      <h1 className="record-title">{job.title}</h1>

      {searchParams.error && ERRORS[searchParams.error] && (
        <p className="notice notice-danger" role="alert">
          {ERRORS[searchParams.error]}
        </p>
      )}

      <div className="card detail-grid">
        <div>
          <p className="detail-label">Customer</p>
          <p>
            {canEditJobs ? (
              <Link href={`/customers/${job.customer.id}`}>{job.customer.name}</Link>
            ) : (
              job.customer.name
            )}
          </p>
          {job.customer.phone && (
            <p>
              <a href={`tel:${job.customer.phone}`}>{job.customer.phone}</a>
            </p>
          )}
        </div>
        <div>
          <p className="detail-label">Property address</p>
          {job.property.label && <p>{job.property.label}</p>}
          {address ? (
            <p>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noreferrer"
                title="Open in Google Maps"
              >
                {address}
              </a>
            </p>
          ) : (
            !job.property.label && <p>—</p>
          )}
          {job.property.accessNotes && <p className="meta">{job.property.accessNotes}</p>}
        </div>
        <div>
          <p className="detail-label">Job details</p>
          <dl className="detail-list">
            <dt>Job type</dt>
            <dd>{formatEnum(job.type)}</dd>
            <dt>Priority</dt>
            <dd>{job.priority ? formatEnum(job.priority) : "—"}</dd>
            <dt>Starts</dt>
            <dd>{job.scheduledStart ? formatDateTime(job.scheduledStart) : "—"}</dd>
            <dt>Ends</dt>
            <dd>{job.scheduledEnd ? formatDateTime(job.scheduledEnd) : "—"}</dd>
            {canViewFinancials && job.quotes[0] && (
              <>
                <dt>From quote</dt>
                <dd>
                  <Link href={`/quotes/${job.quotes[0].id}`}>{job.quotes[0].title ?? "Open quote"}</Link>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>

      {job.description && (
        <div className="card">
          <p className="section-title">Instructions</p>
          <p className="pre-line">{job.description}</p>
        </div>
      )}

      <div className="card">
        <p className="section-title">Product / Service</p>
        {job.lineItems.length === 0 ? (
          <p className="empty">No line items yet.</p>
        ) : (
          <LineItemsTable
            canEdit={canEditJobs}
            showMoney={canViewFinancials}
            items={job.lineItems.map((item) => ({
              id: item.id,
              description: item.description,
              quantity: item.quantity.toNumber(),
              // Prices stay on the server for people who may not see them.
              unitPrice: canViewFinancials ? item.unitPrice.toNumber() : 0,
              lineTotal: canViewFinancials ? item.lineTotal.toNumber() : 0,
              update: updateJobLineItem.bind(null, job.id, item.id),
              remove: deleteJobLineItem.bind(null, job.id, item.id),
            }))}
            footer={[{ label: "Total", value: money(total), strong: true }]}
          />
        )}
        {canEditJobs && job.invoices.length > 0 && (
          <p className="meta no-print">The invoice keeps its own total: changing lines here doesn&apos;t change it.</p>
        )}

        {canEditJobs && (
          <div className="no-print">
            <LineItemForm
              key={job.lineItems.length}
              action={addLineItemForJob}
              inventoryItems={inventoryOptions}
              lowStockThreshold={lowStockThreshold}
            />
          </div>
        )}
      </div>

      <div className="card">
        <p className="section-title">Scheduled visits</p>
        {job.appointments.length === 0 ? (
          <p className="empty">Not scheduled yet.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date and time</th>
                  <th>Assigned</th>
                  <th>Status</th>
                  <th className="no-print">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {job.appointments.map((visit) => {
                  const done = visit.status === "done";
                  const sameDay = businessDateString(visit.startTime) === businessDateString(visit.endTime);
                  return (
                    <tr key={visit.id}>
                      <td className="nowrap">
                        {formatDateTime(visit.startTime)} –{" "}
                        {sameDay ? formatTime(visit.endTime) : formatDateTime(visit.endTime)}
                      </td>
                      <td>{visit.user.fullName}</td>
                      <td>
                        {visitIsLate(visit) ? (
                          <span className="badge badge-danger">Overdue</span>
                        ) : (
                          <span className={statusBadgeClass(visit.status)}>
                            {done ? "Completed" : formatEnum(visit.status)}
                          </span>
                        )}
                      </td>
                      <td className="row-actions no-print">
                        {(canEditJobs || visit.userId === session.userId) && (
                          <form action={setVisitDone.bind(null, visit.id, job.id, !done)}>
                            <button type="submit" className="btn-text">
                              {done ? "Mark Incomplete" : "Complete"}
                            </button>
                          </form>
                        )}
                        {canEditJobs && (
                          <Link href={`/jobs/${job.id}/visits/${visit.id}`} className="btn-text">
                            Edit
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {canEditJobs && (
          <details className="add-panel no-print" key={job.appointments.length}>
            <summary className="btn btn-secondary">New Visit</summary>
            <form action={scheduleThisJob} className="stack divider-top">
              <div className="field">
                <span className="field-label">Team</span>
                <div className="checkbox-list">
                  {technicians.map((tech) => (
                    <label key={tech.id} className="field-inline">
                      <input type="checkbox" name="userIds" value={tech.id} /> {tech.fullName}
                    </label>
                  ))}
                </div>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="startTime">Start</label>
                  <input id="startTime" name="startTime" type="datetime-local" required />
                </div>
                <div className="field">
                  <label htmlFor="endTime">End</label>
                  <input id="endTime" name="endTime" type="datetime-local" required />
                </div>
              </div>
              <div>
                <button type="submit" className="btn">
                  Save Visit
                </button>
              </div>
            </form>
          </details>
        )}
      </div>

      <div className="card">
        <p className="section-title">Labor</p>
        {searchParams.error === "already-clocked-in" && (
          <p className="empty error-text">
            You&apos;re already clocked in on another job. Clock out there first.
          </p>
        )}

        {job.timeEntries.length === 0 ? (
          <p className="empty">No time logged yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Technician</th>
                <th>Clock In</th>
                <th>Clock Out</th>
                <th>Billable</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {job.timeEntries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.user.fullName}</td>
                  <td>{formatDateTime(entry.clockIn)}</td>
                  <td>
                    {entry.clockOut ? (
                      formatDateTime(entry.clockOut)
                    ) : (
                      <>
                        In progress · <LiveTimer since={entry.clockIn} />
                      </>
                    )}
                  </td>
                  <td>{entry.billable ? "Yes" : "No"}</td>
                  <td>
                    <span className={statusBadgeClass(entry.approvalStatus)}>
                      {formatEnum(entry.approvalStatus)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="divider-top">
          {openEntry && openEntry.jobId === job.id ? (
            <>
            <p className="timer-row">
              <LiveTimer since={openEntry.clockIn} className="live-timer-large" />
              <span className="meta">Clocked in at {formatTime(openEntry.clockIn)}</span>
            </p>
            <form
              action={clockOut.bind(null, openEntry.id)}
              className="form-inline"
            >
              <div className="field">
                <label htmlFor="breakMinutes">Break (minutes)</label>
                <input
                  id="breakMinutes"
                  name="breakMinutes"
                  type="number"
                  min="0"
                  defaultValue="0"
                />
              </div>
              <div className="field field-inline">
                <input id="billable" name="billable" type="checkbox" defaultChecked />
                <label htmlFor="billable">Billable</label>
              </div>
              <div className="field">
                <label htmlFor="notes">Notes</label>
                <input id="notes" name="notes" />
              </div>
              <button type="submit" className="btn">
                Clock Out
              </button>
            </form>
            </>
          ) : openEntry ? (
            <p className="empty">
              You&apos;re clocked in on{" "}
              <Link href={`/jobs/${openEntry.jobId}`}>{openEntry.job.title}</Link> (
              <LiveTimer since={openEntry.clockIn} />). Clock out
              there before starting this one.
            </p>
          ) : (
            <form action={clockInToThisJob}>
              <button type="submit" className="btn">
                Clock In
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="card">
        <p className="section-title">Notes</p>
        {job.notes.length === 0 ? (
          <p className="empty">No notes yet.</p>
        ) : (
          <div className="stack">
            {job.notes.map((note) => (
              <div key={note.id}>
                <p className="meta">
                  <strong>{note.user.fullName}</strong> — {formatDateTime(note.createdAt)}
                </p>
                <p>{note.body}</p>
              </div>
            ))}
          </div>
        )}

        <form action={addNoteForJob} className="stack divider-top">
          <div className="field">
            <label htmlFor="body">Add a note</label>
            <textarea id="body" name="body" rows={3} required />
          </div>
          <div>
            <button type="submit" className="btn btn-secondary">
              Add Note
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Attachments</p>
        {job.attachments.length === 0 ? (
          <p className="empty">No attachments yet.</p>
        ) : (
          <div className="stack">
            {job.attachments.map((attachment) => {
              const isImage = IMAGE_EXTENSIONS.some((ext) =>
                attachment.fileUrl.toLowerCase().endsWith(ext),
              );
              return (
                <div key={attachment.id}>
                  <p className="meta">
                    <strong>{attachment.uploader.fullName}</strong> —{" "}
                    {formatDateTime(attachment.createdAt)}
                    {attachment.category && (
                      <>
                        {" "}
                        · <span className="badge">{formatEnum(attachment.category)}</span>
                      </>
                    )}
                  </p>
                  {isImage ? (
                    <a href={attachment.fileUrl} target="_blank" rel="noreferrer">
                      <img
                        src={attachment.fileUrl}
                        alt={attachment.category ? formatEnum(attachment.category) : "Attachment"}
                        className="attachment-thumb"
                      />
                    </a>
                  ) : (
                    <a href={attachment.fileUrl} target="_blank" rel="noreferrer">
                      View file
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <form action={addAttachmentForJob} className="form-inline divider-top">
          <div className="field">
            <label htmlFor="file">File</label>
            <input id="file" name="file" type="file" required />
          </div>
          <div className="field">
            <label htmlFor="category">Category</label>
            <select id="category" name="category" defaultValue="">
              <option value="">—</option>
              {ATTACHMENT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {formatEnum(category)}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-secondary">
            Upload
          </button>
        </form>
      </div>

      {canViewFinancials && (
        <div className="card">
          <p className="section-title">Invoicing</p>
          {job.invoices.length === 0 ? (
            <form action={createInvoiceForJob}>
              <button type="submit" className="btn">
                Create Invoice ({money(total)})
              </button>
            </form>
          ) : (
            <div className="stack">
              {job.invoices.map((invoice) => {
                const updateThisInvoiceStatus = updateInvoiceStatus.bind(
                  null,
                  invoice.id,
                  job.id,
                );
                return (
                  <div key={invoice.id}>
                    <p className="meta">
                      Total: {money(invoice.total)} — Current:{" "}
                      <span className={statusBadgeClass(invoice.status)}>
                        {formatEnum(invoice.status)}
                      </span>
                    </p>
                    <form action={updateThisInvoiceStatus} className="form-inline">
                      <div className="field">
                        <label htmlFor={`invoiceStatus-${invoice.id}`}>Change status</label>
                        <select
                          id={`invoiceStatus-${invoice.id}`}
                          name="status"
                          defaultValue={invoice.status}
                        >
                          {INVOICE_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {formatEnum(status)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button type="submit" className="btn btn-secondary">
                        Update Status
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
