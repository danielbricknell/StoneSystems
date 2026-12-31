"use client";

import { useState } from "react";
import { BillingFields } from "@/components/BillingFields";
import type { JobBilling, Term } from "@/lib/recurring-billing";
import { updateJobBilling } from "../actions";

export function BillingForm({ jobId, saved, term }: { jobId: string; saved: JobBilling; term: Term | null }) {
  const [ok, setOk] = useState(true);
  return (
    <form action={updateJobBilling.bind(null, jobId)} className="stack divider-top">
      <BillingFields saved={saved} term={term} onValid={setOk} />
      <p className="meta">Invoices already made don&apos;t change. Another frequency replaces the reminders that are still open.</p>
      <div>
        <button type="submit" className="btn" disabled={!ok}>
          Save Billing
        </button>
      </div>
    </form>
  );
}
