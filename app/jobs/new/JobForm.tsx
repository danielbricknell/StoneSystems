"use client";

import Link from "next/link";
import { useState } from "react";
import { BillingFields } from "@/components/BillingFields";
import { RecurringFields } from "@/components/RecurringFields";
import { TeamPicker } from "@/components/TeamPicker";
import { VisitTimeFields } from "@/components/VisitTimeFields";
import type { JobBilling, Term } from "@/lib/recurring-billing";

type Property = { id: string; label: string | null; address: string | null };
type Customer = { id: string; name: string; properties: Property[] };
type JobValues = {
  customerId: string;
  propertyId: string;
  title: string;
  description: string | null;
};

// New and Edit Job. A new job can be scheduled and given a team in one go, as
// in Jobber; afterwards that's done with its visits. The customer can't be
// swapped on an existing job.
export function JobForm({
  customers,
  team = [],
  usual,
  recurringMonths = 6,
  recurringBilling,
  today = "",
  job,
  initialCustomerId,
  action,
  cancelHref,
}: {
  customers: Customer[];
  team?: { id: string; fullName: string }[];
  usual?: { start: string; end: string }; // a visit's usual hours; new jobs only
  recurringMonths?: number; // how long a new recurring job runs
  recurringBilling?: JobBilling; // how it's billed to start with
  today?: string;
  job?: JobValues;
  initialCustomerId?: string;
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
}) {
  const [customerId, setCustomerId] = useState(job?.customerId ?? initialCustomerId ?? "");
  const [recurring, setRecurring] = useState(false);
  const [scheduleOk, setScheduleOk] = useState(true);
  const [billingOk, setBillingOk] = useState(true);
  const [term, setTerm] = useState<Term | null>(null);
  const [people, setPeople] = useState<string[]>([]);
  const [instructions, setInstructions] = useState("");
  const properties = customers.find((c) => c.id === customerId)?.properties ?? [];
  const hasProperties = properties.length > 0;

  return (
    <form action={action}>
      <div className="card stack">
        <div className="field">
          <label htmlFor="title">Title *</label>
          <input id="title" name="title" required defaultValue={job?.title} />
        </div>

        <div className="field">
          <label htmlFor="customerId">Customer *</label>
          <select
            id="customerId"
            name="customerId"
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
            disabled={!!job}
            required
          >
            <option value="">Select a customer</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </div>

        {customerId && (
          <div className="field">
            <label htmlFor="propertyId">Property *</label>
            {hasProperties ? (
              <select id="propertyId" name="propertyId" required key={customerId} defaultValue={job?.propertyId}>
                {properties.map((property) => (
                  <option key={property.id} value={property.id}>
                    {property.label ?? property.address ?? "Unlabeled property"}
                  </option>
                ))}
              </select>
            ) : (
              <p className="empty">
                This customer has no properties yet. <Link href={`/customers/${customerId}`}>Add one →</Link>
              </p>
            )}
          </div>
        )}

        <div className="field">
          <label htmlFor="description">Instructions</label>
          <textarea id="description" name="description" rows={3} defaultValue={job?.description ?? ""} />
        </div>
      </div>

      {!job && usual && (
        <div className="card stack">
          <p className="section-title">Schedule</p>
          <fieldset className="choice-row">
            <legend>Job type</legend>
            {[false, true].map((value) => (
              <label key={String(value)} className="field-inline">
                <input
                  type="radio"
                  name="type"
                  value={value ? "recurring" : "one_off"}
                  checked={recurring === value}
                  onChange={() => setRecurring(value)}
                />{" "}
                {value ? "Recurring" : "One-off"}
              </label>
            ))}
          </fieldset>
          {recurring ? (
            <RecurringFields usual={usual} today={today} months={recurringMonths} onValid={setScheduleOk} onTerm={setTerm} />
          ) : (
            <VisitTimeFields usual={usual} required={people.length > 0 || instructions.trim() !== ""} />
          )}
          {team.length > 0 && (
            <TeamPicker
              team={team}
              onChange={(id, on) => setPeople((prev) => (on ? [...prev, id] : prev.filter((other) => other !== id)))}
            />
          )}
          <div className="field">
            <label htmlFor="instructions">Visit instructions</label>
            <textarea
              id="instructions"
              name="instructions"
              rows={2}
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </div>
          {!recurring && <p className="meta">Leave this empty to add the job without a visit.</p>}
        </div>
      )}

      {recurring && recurringBilling && (
        <div className="card stack">
          <p className="section-title">Billing</p>
          <BillingFields saved={recurringBilling} term={term} onValid={setBillingOk} />
        </div>
      )}

      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn" disabled={(!!customerId && !hasProperties) || (recurring && !(scheduleOk && billingOk))}>
          Save Job
        </button>
      </div>
    </form>
  );
}
