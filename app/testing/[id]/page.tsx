import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/time";
import { sideBySide } from "@/lib/testing/check";
import { statusOf } from "@/lib/testing/labels";
import { updateFindings } from "../actions";
import { StatusFields } from "../StatusForm";
import { pageAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function FindingPage({ params, searchParams }: { params: { id: string }; searchParams: Record<string, string | undefined> }) {
  await pageAdmin();
  if (!/^[0-9a-f-]{36}$/.test(params.id)) notFound();
  const finding = await prisma.testingFinding.findUnique({ where: { id: params.id }, include: { notes: { orderBy: { createdAt: "asc" } } } });
  if (!finding) notFound();
  const record = await sideBySide(finding.kind, finding.externalId);
  const status = statusOf(finding.status);
  const compared = finding.kind !== "report" && finding.kind !== "error";
  // The row's own difference first, unless the figures below already show it.
  const rows = record.rows.some((r) => r.what === finding.field) ? record.rows : [{ what: finding.field, theirs: finding.theirs ?? "", ours: finding.ours ?? "" }, ...record.rows];

  return (
    <main>
      <div className="record-header">
        <span className={status.tone}>{status.label}</span>
        <div className="record-actions">
          {record.jobberHref && (
            <a href={record.jobberHref} className="btn btn-secondary" target="_blank" rel="noreferrer">
              Open in Jobber
            </a>
          )}
          {record.ourHref && (
            <Link href={record.ourHref} className="btn btn-secondary">
              Open in Stone Systems
            </Link>
          )}
        </div>
      </div>
      <h1 className="record-title">
        <span className="record-number">{finding.field}</span>
        {finding.label}
      </h1>

      {searchParams.reported && <p className="notice notice-success" role="status">Problem saved.</p>}
      {searchParams.updated && <p className="notice notice-success" role="status">Saved.</p>}
      {searchParams.error === "note" && <p className="notice notice-danger" role="alert">Not saved. Explained needs a note saying why.</p>}

      {compared && (
        <div className="card table-scroll">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>{finding.kind === "quickbooks" ? "QuickBooks" : "Jobber"}</th>
                <th>Stone Systems</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.what}>
                  <td>{row.what}</td>
                  <td className="cell-text">{row.theirs || "—"}</td>
                  <td className="cell-text">{row.what === finding.field ? <strong>{row.ours || "—"}</strong> : row.ours || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {finding.kind === "error" && (
        <div className="card">
          <p className="section-title">What went wrong</p>
          <p className="pre-line">{finding.ours}</p>
        </div>
      )}
      {finding.fileUrl && (
        <div className="card">
          <p className="section-title">Screenshot</p>
          <a href={finding.fileUrl} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={finding.fileUrl} alt="Screenshot of the problem" className="testing-screenshot" />
          </a>
        </div>
      )}

      <div className="card">
        <p className="section-title">Notes</p>
        {finding.notes.length === 0 && <p className="meta">No notes yet.</p>}
        {finding.notes.map((note) => (
          <div key={note.id} className="testing-note">
            <p className="pre-line">{note.body}</p>
            <p className="meta">
              {note.author}, {formatDateTime(note.createdAt)}
            </p>
          </div>
        ))}
        <form key={finding.notes.length} action={updateFindings} className="stack">
          <input type="hidden" name="id" value={finding.id} />
          <input type="hidden" name="back" value={`/testing/${finding.id}`} />
          <StatusFields value={finding.status} label="Status" />
          <div>
            <button type="submit" className="btn">
              Save
            </button>
          </div>
        </form>
      </div>
      <p className="meta">
        First seen {formatDateTime(finding.firstSeen)}, last seen {formatDateTime(finding.lastSeen)}.
      </p>
    </main>
  );
}
