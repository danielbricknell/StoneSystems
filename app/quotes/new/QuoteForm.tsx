"use client";

import Link from "next/link";
import { useState } from "react";

type Property = { id: string; label: string | null; address: string | null };
type Customer = { id: string; name: string; properties: Property[] };
type QuoteValues = {
  title: string | null;
  customerId: string;
  propertyId: string | null;
  notes: string | null;
  expiresAt: string; // "YYYY-MM-DD" or ""
};

// New and Edit Quote. The customer can't be swapped on an existing quote.
export function QuoteForm({
  customers,
  quote,
  initialCustomerId,
  action,
  cancelHref,
}: {
  customers: Customer[];
  quote?: QuoteValues;
  initialCustomerId?: string;
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
}) {
  const [customerId, setCustomerId] = useState(quote?.customerId ?? initialCustomerId ?? "");
  const properties = customers.find((c) => c.id === customerId)?.properties ?? [];
  // Most customers have one property, so it's picked for them, as in Jobber.
  const defaultProperty = quote ? quote.propertyId ?? "" : properties.length === 1 ? properties[0]!.id : "";

  return (
    <form action={action}>
      <div className="card stack">
        <div className="field">
          <label htmlFor="title">Title</label>
          <input
            id="title"
            name="title"
            type="text"
            maxLength={200}
            placeholder="e.g. Access control upgrade"
            defaultValue={quote?.title ?? ""}
          />
        </div>

        <div className="field">
          <label htmlFor="customerId">Customer *</label>
          <select
            id="customerId"
            name="customerId"
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
            disabled={!!quote}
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

        <div className="field">
          <label htmlFor="propertyId">Property</label>
          <select id="propertyId" name="propertyId" defaultValue={defaultProperty} key={customerId}>
            <option value="">Not tied to a property yet</option>
            {properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.label ?? property.address ?? "Unlabeled property"}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={3} placeholder="Scope, terms, etc." defaultValue={quote?.notes ?? ""} />
        </div>

        <div className="field">
          <label htmlFor="expiresAt">Expires</label>
          <input id="expiresAt" name="expiresAt" type="date" defaultValue={quote?.expiresAt ?? ""} />
        </div>
      </div>

      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn">
          Save Quote
        </button>
      </div>
    </form>
  );
}
