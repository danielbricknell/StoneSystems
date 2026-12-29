import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { money } from "@/lib/money";
import { formatCalendarDate, formatDateTime } from "@/lib/time";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteExpense, setExpenseReviewed, updateExpense } from "../actions";
import { ExpenseFields } from "../ExpenseFields";
import { expenseFormOptions } from "../form-options";
import { EXPENSE_ERRORS } from "../receipt-limits";

export default async function ExpensePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const session = await requireSession();
  const seesAll = await hasPermission(session.userId, "view_financials");
  const expense = await prisma.expense
    .findUnique({ where: { id: params.id }, include: { enterer: true, reviewer: true, job: true, vendor: true } })
    .catch(() => null);
  if (!expense) notFound();
  if (!seesAll && expense.enteredBy !== session.userId) redirect("/expenses");
  const canEdit = seesAll || !expense.reviewedAt;
  const { jobs, people, vendors } = await expenseFormOptions(session.userId, seesAll, expense);
  const error = searchParams.error && EXPENSE_ERRORS[searchParams.error];

  return (
    <main className="narrow">
      <div className="record-header">
        <span className={expense.reviewedAt ? "badge badge-success" : "badge badge-warning"}>
          {expense.reviewedAt ? "Reviewed" : "Not reviewed"}
        </span>
        {seesAll && (
          <form action={setExpenseReviewed.bind(null, expense.id, !expense.reviewedAt)}>
            <button type="submit" className="btn btn-secondary">
              {expense.reviewedAt ? "Mark as Not Reviewed" : "Mark as Reviewed"}
            </button>
          </form>
        )}
      </div>
      <h1 className="record-title">{expense.name}</h1>
      <p className="meta">
        Entered by {expense.enterer.fullName} on {formatDateTime(expense.createdAt)}
        {expense.reviewedAt &&
          `. Reviewed by ${expense.reviewer?.fullName ?? "the office"} on ${formatDateTime(expense.reviewedAt)}`}
        .
      </p>
      {error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {error}
        </p>
      )}
      {canEdit ? (
        <>
          <form action={updateExpense.bind(null, expense.id)}>
            <ExpenseFields
              key={expense.updatedAt.toISOString()}
              jobs={jobs}
              people={people}
              vendors={vendors}
              values={{ ...expense, amount: expense.amount.toNumber() }}
            />
            <div className="form-footer">
              <Link href="/expenses" className="btn btn-secondary">
                Cancel
              </Link>
              <button type="submit" className="btn">
                Save Expense
              </button>
            </div>
          </form>
          <ConfirmButton
            action={deleteExpense.bind(null, expense.id)}
            label="Delete Expense"
            question="Delete this expense?"
          />
        </>
      ) : (
        <div className="card">
          <dl className="detail-list">
            <dt>Total</dt>
            <dd>{money(expense.amount)}</dd>
            <dt>Date</dt>
            <dd>{formatCalendarDate(expense.spentOn, { dateStyle: "medium" })}</dd>
            <dt>Vendor</dt>
            <dd>{expense.vendor?.name ?? "—"}</dd>
            <dt>Job</dt>
            <dd>{expense.job ? <Link href={`/jobs/${expense.job.id}`}>{expense.job.title}</Link> : "Not for a job"}</dd>
            <dt>Description</dt>
            <dd>{expense.description ?? "—"}</dd>
            <dt>Receipt</dt>
            <dd>
              {expense.receiptUrl ? (
                <a href={expense.receiptUrl} target="_blank" rel="noreferrer">
                  Open receipt
                </a>
              ) : (
                "—"
              )}
            </dd>
          </dl>
          <p className="meta">The office has reviewed this, so it can&apos;t be changed here any more.</p>
        </div>
      )}
    </main>
  );
}
