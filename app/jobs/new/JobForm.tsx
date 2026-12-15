"use client";

import Link from "next/link";
import { useState } from "react";

type Property = { id: string; label: string | null; address: string | null };
type Customer = { id: string; name: string; properties: Property[] };
type JobValues = {
  customerId: string;
  propertyId: string;
  title: string;
  type: string;
  priority: string | null;
  description: string | null;
};

// New and Edit Job. A new job can be scheduled and given a team in one go, as
// in Jobber; afterwards that's done with its visits. The customer can't be
// swapped on an existing job.
export function JobForm({
  customers,
  team = [],
  job,
  initialCustomerId,
  action,
  cancelHref,
}: {
  customers: Customer[];
  team?: { id: string; fullName: string }[];
  job?: JobValues;
  initialCustomerId?: string;
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
}) {
  const [customerId, setCustomerId] = useState(job?.customerId ?? initialCustomerId ?? "");
  const [start, setStart] = useState("");
  const [people, setPeople] = useState<string[]>([]);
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

        <div className="form-grid">
          <div className="field">
            <label htmlFor="type">Type *</label>
            <select id="type" name="type" required defaultValue={job?.type ?? "service_call"}>
              <option value="service_call">Service call</option>
              <option value="small_job">Small job</option>
              <option value="large_project">Large project</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="priority">Priority</label>
            <select id="priority" name="priority" defaultValue={job?.priority ?? ""}>
              <option value="">—</option>
              <option value="normal">Normal</option>
              <option value="urgent">Urgent</option>
              <option value="emergency">Emergency</option>
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="description">Instructions</label>
          <textarea id="description" name="description" rows={3} defaultValue={job?.description ?? ""} />
        </div>
      </div>

      {!job && (
        <div className="card stack">
          <p className="section-title">Schedule</p>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="scheduledStart">Start</label>
              <input
                id="scheduledStart"
                name="scheduledStart"
                type="datetime-local"
                value={start}
                onChange={(event) => setStart(event.target.value)}
                required={people.length > 0}
              />
            </div>
            <div className="field">
              <label htmlFor="scheduledEnd">End</label>
              <input
                id="scheduledEnd"
                name="scheduledEnd"
                type="datetime-local"
                min={start || undefined}
                required={people.length > 0}
              />
            </div>
          </div>
          {team.length > 0 && (
            <div className="field">
              <span className="field-label">Team</span>
              <div className="checkbox-list">
                {team.map((person) => (
                  <label key={person.id} className="field-inline">
                    <input
                      type="checkbox"
                      name="userIds"
                      value={person.id}
                      onChange={(event) =>
                        setPeople((prev) =>
                          event.target.checked ? [...prev, person.id] : prev.filter((id) => id !== person.id),
                        )
                      }
                    />{" "}
                    {person.fullName}
                  </label>
                ))}
              </div>
            </div>
          )}
          <p className="meta">Leave this empty to schedule the job later.</p>
        </div>
      )}

      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn" disabled={!!customerId && !hasProperties}>
          Save Job
        </button>
      </div>
    </form>
  );
}
