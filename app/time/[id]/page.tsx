import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { assessmentOptions } from "@/lib/assessment-options";
import { getSetting } from "@/lib/settings";
import { businessDateString } from "@/lib/time";
import { needsReview } from "@/lib/time-approval";
import { readBack } from "@/lib/time-back";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteTimeEntry, updateTimeEntry } from "../actions";
import { TIME_ENTRY_ERRORS } from "../entry-errors";
import { ReviewFlag } from "../ReviewFlag";
import { TimeEntryFields } from "../TimeEntryFields";

export default async function EditTimeEntryPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string; back?: string };
}) {
  const session = await requireSession();
  const canApprove = await hasPermission(session.userId, "approve_timesheets");
  const entry = await prisma.timeEntry
    .findUnique({ where: { id: params.id }, include: { user: { select: { fullName: true } } } })
    .catch(() => null);
  if (!entry) notFound();
  if (!canApprove && (entry.userId !== session.userId || entry.approvalStatus === "approved")) redirect("/time");

  const [jobs, setCategories, assessments] = await Promise.all([
    prisma.job.findMany({
      where: { OR: [{ status: { not: "closed" } }, ...(entry.jobId ? [{ id: entry.jobId }] : [])] },
      orderBy: [{ customer: { name: "asc" } }, { title: "asc" }],
      select: { id: true, number: true, title: true, customer: { select: { name: true } } },
    }),
    getSetting("timesheets.categories"),
    assessmentOptions("entry", entry.requestId),
  ]);
  // Keep offering the entry's own category even if it's gone from Settings.
  const categories =
    entry.category && !setCategories.includes(entry.category) ? [entry.category, ...setCategories] : setCategories;
  const back = readBack(searchParams.back);
  const error = searchParams.error && TIME_ENTRY_ERRORS[searchParams.error];

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Time Entry</h1>
      </div>
      {error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {error}
        </p>
      )}
      <ReviewFlag reason={entry.reviewReason} settled={!needsReview(entry)} />
      {entry.approvalStatus === "approved" && (
        <p className="notice notice-info">This time is approved. Saving a change means it needs approving again.</p>
      )}
      <form action={updateTimeEntry.bind(null, entry.id)}>
        {back && <input type="hidden" name="back" value={back} />}
        <TimeEntryFields
          personName={entry.user.fullName}
          jobs={jobs}
          assessments={assessments}
          categories={categories}
          values={entry}
          endRequired={entry.clockOut !== null}
        />
        <div className="form-footer">
          <Link href={back ?? `/time?view=day&date=${businessDateString(entry.clockIn)}`} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save
          </button>
        </div>
      </form>
      <ConfirmButton action={deleteTimeEntry.bind(null, entry.id, back)} label="Delete Time Entry" question="Delete this time entry?" />
    </main>
  );
}
