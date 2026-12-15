"use client";

import Link from "next/link";
import { useState } from "react";

type Property = { id: string; label: string | null; address: string | null };
type Customer = { id: string; name: string; properties: Property[] };
type RequestValues = {
  title: string | null;
  description: string | null;
  customerId: string | null;
  propertyId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  propertyAddress: string | null;
};

// New and Edit Request. For someone who isn't a customer yet, their details
// stay on the request; converting it makes the customer.
export function RequestForm({
  customers,
  values,
  initialCustomerId = "",
  action,
  cancelHref,
}: {
  customers: Customer[];
  values?: RequestValues;
  initialCustomerId?: string;
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
}) {
  const [customerId, setCustomerId] = useState(values ? (values.customerId ?? "") : initialCustomerId);
  const properties = customers.find((customer) => customer.id === customerId)?.properties ?? [];
  const defaultProperty =
    values && values.customerId === customerId
      ? (values.propertyId ?? "")
      : properties.length === 1
        ? properties[0]!.id
        : "";

  return (
    <form action={action}>
      <div className="card stack">
        <div className="field">
          <label htmlFor="title">Title *</label>
          <input
            id="title"
            name="title"
            required
            maxLength={200}
            placeholder="e.g. Gate camera is offline"
            defaultValue={values?.title ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor="customerId">Customer</label>
          <select
            id="customerId"
            name="customerId"
            value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
          >
            <option value="">Not a customer yet</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </div>
        {customerId ? (
          <div className="field">
            <label htmlFor="propertyId">Property</label>
            <select id="propertyId" name="propertyId" defaultValue={defaultProperty} key={customerId}>
              <option value="">Not known yet</option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.label ?? property.address ?? "Unlabeled property"}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="form-grid">
            <div className="field">
              <label htmlFor="customerName">Name *</label>
              <input id="customerName" name="customerName" required defaultValue={values?.customerName ?? ""} />
            </div>
            <div className="field">
              <label htmlFor="customerPhone">Phone</label>
              <input id="customerPhone" name="customerPhone" type="tel" defaultValue={values?.customerPhone ?? ""} />
            </div>
            <div className="field">
              <label htmlFor="customerEmail">Email</label>
              <input id="customerEmail" name="customerEmail" type="email" defaultValue={values?.customerEmail ?? ""} />
            </div>
            <div className="field">
              <label htmlFor="propertyAddress">Property address</label>
              <input id="propertyAddress" name="propertyAddress" defaultValue={values?.propertyAddress ?? ""} />
            </div>
          </div>
        )}
        <div className="field">
          <label htmlFor="description">Details</label>
          <textarea
            id="description"
            name="description"
            rows={5}
            placeholder="What do they need? When would they like it done?"
            defaultValue={values?.description ?? ""}
          />
        </div>
      </div>
      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn">
          Save Request
        </button>
      </div>
    </form>
  );
}
