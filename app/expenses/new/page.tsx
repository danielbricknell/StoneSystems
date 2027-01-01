import Link from "next/link";
import { businessDateString } from "@/lib/time";
import { createExpense } from "../actions";
import { ExpenseFields } from "../ExpenseFields";
import { expenseFormOptions } from "../form-options";
import { EXPENSE_ERRORS } from "../receipt-limits";
import { can, pageLevel } from "@/lib/permissions";

export default async function NewExpensePage({ searchParams }: { searchParams: { job?: string; error?: string } }) {
  const session = await pageLevel("expenses", "own");
  const { jobs, people, vendors } = await expenseFormOptions(
    session.userId,
    await can(session.userId, "expenses", "all"),
  );
  const fromJob = jobs.find((job) => job.id === searchParams.job)?.id ?? null;
  const error = searchParams.error && EXPENSE_ERRORS[searchParams.error];

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Expense</h1>
      </div>
      {error && (
        <p className="notice notice-danger" role="alert">
          Not saved. {error}
        </p>
      )}
      <form action={createExpense}>
        {fromJob && <input type="hidden" name="fromJob" value={fromJob} />}
        <ExpenseFields
          jobs={jobs}
          people={people}
          vendors={vendors}
          values={{
            name: "",
            description: null,
            spentOn: businessDateString(),
            amount: null,
            jobId: fromJob,
            vendorId: null,
            reimburseToId: null,
            receiptUrl: null,
          }}
        />
        <div className="form-footer">
          <Link href={fromJob ? `/jobs/${fromJob}` : "/expenses"} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Expense
          </button>
        </div>
      </form>
    </main>
  );
}
