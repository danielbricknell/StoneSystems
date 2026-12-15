"use client";

import { useMemo, useState } from "react";
import { convertServiceRequest, convertServiceRequestToQuote } from "../actions";

type Property = { id: string; label: string | null; address: string | null };
type Customer = { id: string; name: string; properties: Property[] };

export function ConvertServiceRequestForm({
  requestId,
  customers,
  defaultCustomerName,
  defaultPropertyAddress,
  defaultTitle,
  customerId: matchedCustomerId,
  propertyId: matchedPropertyId,
  canQuote,
}: {
  requestId: string;
  customers: Customer[];
  defaultCustomerName: string;
  defaultPropertyAddress: string;
  defaultTitle: string;
  customerId: string | null;
  propertyId: string | null;
  canQuote: boolean;
}) {
  const [customerId, setCustomerId] = useState(matchedCustomerId ?? "");

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId),
    [customers, customerId],
  );

  return (
    <form action={convertServiceRequest.bind(null, requestId)} className="stack">
      <div className="field">
        <label htmlFor="customerId">Customer</label>
        <select
          id="customerId"
          name="customerId"
          value={customerId}
          onChange={(event) => setCustomerId(event.target.value)}
        >
          <option value="">+ Create new customer ({defaultCustomerName})</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="propertyId">Property</label>
        <select id="propertyId" name="propertyId" defaultValue={customerId === matchedCustomerId ? (matchedPropertyId ?? "") : ""} key={customerId}>
          <option value="">
            + Create new property ({defaultPropertyAddress || "no address given"})
          </option>
          {selectedCustomer?.properties.map((property) => (
            <option key={property.id} value={property.id}>
              {property.label ?? property.address ?? "Unlabeled property"}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="title">Title *</label>
        <input id="title" name="title" required defaultValue={defaultTitle} />
      </div>

      <div className="field">
        <label htmlFor="type">Job type (for a job) *</label>
        <select id="type" name="type" required defaultValue="service_call">
          <option value="service_call">Service call</option>
          <option value="small_job">Small job</option>
          <option value="large_project">Large project</option>
        </select>
      </div>

      <div className="button-row">
        {canQuote && (
          <button type="submit" className="btn" formAction={convertServiceRequestToQuote.bind(null, requestId)}>
            Convert to Quote
          </button>
        )}
        <button type="submit" className={canQuote ? "btn btn-secondary" : "btn"}>
          Convert to Job
        </button>
      </div>
    </form>
  );
}
