import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { assessmentOptions } from "@/lib/assessment-options";
import { getSetting } from "@/lib/settings";
import { businessDateString, isDateString } from "@/lib/time";
import { GENERAL } from "@/lib/time-work";
import { createTimeEntry } from "../actions";
import { TIME_ENTRY_ERRORS } from "../entry-errors";
import { TimeEntryFields } from "../TimeEntryFields";

export default async function NewTimeEntryPage({
  searchParams,
}: {
  searchParams: { date?: string; person?: string; error?: string };
}) {
  const session = await requireSession();
  const canApprove = await hasPermission(session.userId, "approve_timesheets");
  const [jobs, people, categories, assessments] = await Promise.all([
    prisma.job.findMany({
      where: { status: { not: "closed" } },
      orderBy: [{ customer: { name: "asc" } }, { title: "asc" }],
      select: { id: true, number: true, title: true, customer: { select: { name: true } } },
    }),
    canApprove
      ? prisma.user.findMany({
          where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
          orderBy: { fullName: "asc" },
          select: { id: true, fullName: true },
        })
      : undefined,
    getSetting("timesheets.categories"),
    assessmentOptions("entry"),
  ]);
  const day = isDateString(searchParams.date) ? searchParams.date : businessDateString();
  const error = searchParams.error && TIME_ENTRY_ERRORS[searchParams.error];

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Time Entry</h1>
      </div>
      {error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {error}
        </p>
      )}
      <form action={createTimeEntry}>
        <TimeEntryFields
          people={people}
          personName={session.fullName}
          jobs={jobs}
          assessments={assessments}
          categories={categories}
          endRequired
          values={{
            userId: people?.some((p) => p.id === searchParams.person) ? searchParams.person! : session.userId,
            jobId: null,
            requestId: null,
            category: GENERAL,
            clockIn: `${day}T08:00`,
            clockOut: null,
            breakMinutes: 0,
            billable: true,
            notes: null,
          }}
        />
        <div className="form-footer">
          <Link href={`/time?view=day&date=${day}`} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save
          </button>
        </div>
      </form>
    </main>
  );
}
