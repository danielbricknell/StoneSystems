import Link from "next/link";
import { ConfirmButton } from "@/components/ConfirmButton";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ListOverview, ShowMore, SortHeader } from "@/components/ListParts";
import { PAGE_SIZE, listHref, matchesSearch, param, rowsToShow, sortFrom, sortRows, type SearchParams } from "@/lib/list-params";
import { prisma } from "@/lib/prisma";
import { TESTING_KINDS, getSetting } from "@/lib/settings";
import { formatDateTime, formatShortDate } from "@/lib/time";
import { CANT_COPY } from "@/lib/testing/check";
import { dailyCopyDue, lastRuns } from "@/lib/testing/copy";
import { jobberConfigured, jobberConnection } from "@/lib/testing/jobber";
import { KINDS, OPEN_STATUSES, STATUSES, kindGroup, statusOf } from "@/lib/testing/labels";
import { realQuickBooks, realQuickBooksConfigured } from "@/lib/testing/quickbooks";
import { disconnectFromJobber, disconnectFromQuickBooks, saveTestingSettings, updateFindings } from "./actions";
import { CopyNow } from "./CopyNow";
import { StatusFields } from "./StatusForm";
import { pageAdmin } from "@/lib/permissions";

const PATH = "/testing";
export const dynamic = "force-dynamic";

const MESSAGES: Record<string, { tone: "success" | "danger"; text: string }> = {
  connected: { tone: "success", text: "Connected to Jobber. Stone Systems can read from it, and can't change anything there." },
  disconnected: { tone: "success", text: "Disconnected from Jobber. Everything already copied is still here." },
  not_configured: { tone: "danger", text: "This server doesn't have its Jobber app keys yet." },
  denied: { tone: "danger", text: "Jobber wasn't connected: access wasn't allowed." },
  state: { tone: "danger", text: "That sign-in had expired. Please try Connect to Jobber again." },
  updated: { tone: "success", text: "Saved." },
  saved: { tone: "success", text: "Settings saved." },
  none: { tone: "danger", text: "Not saved. Tick the rows to change first." },
  note: { tone: "danger", text: "Not saved. Explained needs a note saying why." },
  token: { tone: "danger", text: "Jobber didn't accept the connection. Please try again." },
  qb_connected: { tone: "success", text: "Connected to the real QuickBooks, only to read. Press Copy now to compare." },
  qb_disconnected: { tone: "success", text: "Disconnected from the real QuickBooks. Everything already read is still here." },
  qb_not_configured: { tone: "danger", text: "This server doesn't have the live QuickBooks keys yet." },
  qb_denied: { tone: "danger", text: "QuickBooks wasn't connected: access wasn't allowed." },
  qb_state: { tone: "danger", text: "That sign-in had expired. Please try Connect to QuickBooks again." },
  qb_token: { tone: "danger", text: "QuickBooks didn't accept the connection. Please try again." },
};
const DONE = ["connected", "disconnected", "updated", "saved", "qb_connected", "qb_disconnected"];

// Admins only (middleware.ts). Errors and differences found while Stone
// Systems is tested against Jobber; removed at the switch from Jobber.
export default async function TestingPage({ searchParams }: { searchParams: SearchParams }) {
  await pageAdmin();
  const [connection, findings, runs, due, settings, notes, quickBooks] = await Promise.all([
    jobberConnection(),
    prisma.testingFinding.findMany(),
    lastRuns(),
    dailyCopyDue(),
    getSetting("testing.jobber"),
    prisma.testingNote.count(),
    realQuickBooks(),
  ]);
  const message = MESSAGES[param(searchParams, "error") || (DONE.find((k) => param(searchParams, k)) ?? "")];

  // Without a status chosen: what still needs someone.
  const status = param(searchParams, "status");
  const kind = param(searchParams, "kind");
  const what = param(searchParams, "what");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["record", "what", "status", "seen"], { key: "status", dir: "asc" });
  const inStatus = (value: string) => (status === "all" ? true : status ? value === status : OPEN_STATUSES.includes(value));
  const filtered = findings.filter(
    (f) => inStatus(f.status) && (!kind || kindGroup(f.kind) === kind) && (!what || f.field === what) && matchesSearch(q, [f.label, f.field, f.theirs, f.ours]),
  );
  const order = STATUSES.map((s) => s.value as string);
  const sorted = sortRows(
    sortRows(filtered, (f) => f.label, "asc"),
    (f) => (sort.key === "record" ? f.label : sort.key === "what" ? f.field : sort.key === "seen" ? f.firstSeen : order.indexOf(f.status)),
    sort.dir,
  );
  const shown = sorted.slice(0, rowsToShow(searchParams));
  // The address to come back to, without the message of the last change.
  const here = listHref(PATH, searchParams, Object.fromEntries(["error", ...DONE].map((key) => [key, null])));
  const count = (test: (f: (typeof findings)[number]) => boolean) => findings.filter(test).length;
  const failed = runs.last?.status === "failed" ? runs.last : null;

  return (
    <main>
      <div className="page-header">
        <h1>Testing</h1>
        <div className="page-header-actions">
          <Link href="/testing/report" className="btn btn-secondary">
            Report a problem
          </Link>
          {connection && <CopyNow auto={due} />}
        </div>
      </div>
      <p className="meta">
        Errors and differences found while Stone Systems is tested against Jobber and QuickBooks.{" "}
        {runs.complete ? `Last copied from Jobber: ${formatDateTime(runs.complete.finishedAt ?? runs.complete.startedAt)}.` : "Nothing copied from Jobber yet."}
        {failed && ` The copy on ${formatDateTime(failed.startedAt)} stopped: ${failed.error}`}
      </p>

      {message && (
        <p className={`notice notice-${message.tone}`} role="status">
          {message.text}
        </p>
      )}

      <ListOverview
        items={[
          ...STATUSES.map((s) => ({
            label: s.label,
            count: count((f) => f.status === s.value),
            href: listHref(PATH, {}, { status: s.value }),
            active: status === s.value,
          })),
          {
            label: CANT_COPY,
            count: count((f) => f.field === CANT_COPY && f.status !== "fixed"),
            href: listHref(PATH, {}, { what: CANT_COPY }),
            active: what === CANT_COPY,
          },
        ]}
      />
      <ListHeading title={status === "all" ? "Everything" : status ? statusOf(status).label : "Needs attention"} count={filtered.length} />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir"), what }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [{ value: "", label: "Needs attention" }, { value: "all", label: "All" }, ...STATUSES.map(({ value, label }) => ({ value, label }))],
          },
          { name: "kind", label: "Record", value: kind, options: [{ value: "", label: "All" }, ...KINDS] },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{findings.length === 0 ? "Nothing found yet." : "Nothing here."}</p>
      ) : (
        <form key={notes} action={updateFindings}>
          <input type="hidden" name="back" value={here} />
          <div className="table-scroll">
            <table className="table-clickable">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Choose</span>
                  </th>
                  <SortHeader path={PATH} params={searchParams} sort={sort} column="record">
                    Record
                  </SortHeader>
                  <SortHeader path={PATH} params={searchParams} sort={sort} column="what">
                    What
                  </SortHeader>
                  <th>Jobber / QuickBooks</th>
                  <th>Stone Systems</th>
                  <SortHeader path={PATH} params={searchParams} sort={sort} column="seen">
                    First seen
                  </SortHeader>
                  <SortHeader path={PATH} params={searchParams} sort={sort} column="status">
                    Status
                  </SortHeader>
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr key={f.id}>
                    <td className="testing-pick">
                      <input type="checkbox" name="id" value={f.id} aria-label={`Choose ${f.label}`} />
                    </td>
                    <td className="cell-text">
                      <Link href={`/testing/${f.id}`} className="row-link">
                        {f.label}
                      </Link>
                    </td>
                    <td>{f.field}</td>
                    <td className="cell-text">{f.theirs || "—"}</td>
                    <td className="cell-text">
                      <span className="clamp-2">{f.ours || "—"}</span>
                    </td>
                    <td className="nowrap">{formatShortDate(f.firstSeen)}</td>
                    <td>
                      <span className={statusOf(f.status).tone}>{statusOf(f.status).label}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="card testing-bulk">
            <summary>Change the ticked rows</summary>
            <div className="stack">
              <StatusFields label="New status" />
              <div>
                <button type="submit" className="btn">
                  Save
                </button>
              </div>
            </div>
          </details>
        </form>
      )}
      <ShowMore path={PATH} params={searchParams} shown={shown.length} total={sorted.length} step={PAGE_SIZE} />

      <div className="card">
        <p className="section-title">Settings</p>
        <form action={saveTestingSettings} className="stack">
          <label className="field-inline">
            <input type="checkbox" name="daily" defaultChecked={settings.daily} />
            Copy from Jobber every day around 4 AM
          </label>
          <fieldset className="testing-kinds">
            <legend>Compare</legend>
            {TESTING_KINDS.map((k) => (
              <label key={k.value} className="field-inline">
                <input type="checkbox" name="kinds" value={k.value} defaultChecked={settings.kinds.includes(k.value)} />
                {k.label}
              </label>
            ))}
          </fieldset>
          <div>
            <button type="submit" className="btn">
              Save
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <p className="section-title">Jobber</p>
        {connection ? (
          <>
            <p>
              <span className="badge badge-success">Connected</span> <strong>{connection.accountName ?? "Jobber account"}</strong>
            </p>
            <p className="meta">Read only, since {formatDateTime(connection.since)}. Nothing is ever sent to Jobber.</p>
            <ConfirmButton
              action={disconnectFromJobber}
              label="Disconnect"
              question="Disconnect from Jobber? Everything already copied stays here."
              confirmLabel="Disconnect"
            />
          </>
        ) : (
          <>
            <p className="meta">
              A Jobber admin approves this once. Stone Systems can then read from Jobber, and can&apos;t change anything there.
            </p>
            {jobberConfigured() ? (
              <a href="/api/testing/jobber/connect" className="btn">
                Connect to Jobber
              </a>
            ) : (
              <p className="empty">This server doesn&apos;t have its Jobber app keys yet.</p>
            )}
          </>
        )}
      </div>

      <div className="card">
        <p className="section-title">Real QuickBooks</p>
        {quickBooks ? (
          <>
            <p>
              <span className="badge badge-success">Connected</span> <strong>{quickBooks.companyName ?? "QuickBooks company"}</strong>
            </p>
            <p className="meta">Read only, since {formatDateTime(quickBooks.since)}. Nothing is ever sent there. It&apos;s read at the end of each copy.</p>
            <ConfirmButton
              action={disconnectFromQuickBooks}
              label="Disconnect"
              question="Disconnect from the real QuickBooks? Everything already read stays here."
              confirmLabel="Disconnect"
            />
          </>
        ) : (
          <>
            <p className="meta">
              A QuickBooks admin approves this once. Stone Systems then reads invoices and payments from the real QuickBooks to compare them. It never
              changes anything there, and invoices still go to the sandbox company.
            </p>
            {realQuickBooksConfigured() ? (
              <a href="/api/testing/quickbooks/connect" className="btn">
                Connect to QuickBooks
              </a>
            ) : (
              <p className="empty">This server doesn&apos;t have the live QuickBooks keys yet.</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
