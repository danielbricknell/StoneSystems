"use client";

import Link from "next/link";
import { useState } from "react";
import { VisitDate } from "@/components/DateWithTime";
import { SubmitButton } from "@/components/SubmitButton";
import { money } from "@/lib/money";
import type { VisitLines } from "@/lib/visits";

type Visit = { id: string; when: VisitLines; done: boolean };

// `totals`: what the invoice comes to for that many visits.
export function VisitChoice({
  visits,
  ticked,
  totals,
  action,
  cancelHref,
}: {
  visits: Visit[];
  ticked: string[];
  totals: number[];
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
}) {
  const [chosen, setChosen] = useState(new Set(ticked));
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const id of ids) on ? next.add(id) : next.delete(id);
    setChosen(next);
  };
  const completing = visits.filter((visit) => !visit.done && chosen.has(visit.id)).length;

  return (
    <form action={action}>
      <div className="card stack">
        {visits.length === 0 ? (
          <p className="empty">Every visit of this job is invoiced already.</p>
        ) : (
          <>
            <label className="field-inline">
              <input
                type="checkbox"
                checked={chosen.size === visits.length}
                onChange={(event) => toggle(visits.map((visit) => visit.id), event.target.checked)}
              />{" "}
              Select all
            </label>
            <table className="table-compact">
              <thead>
                <tr>
                  <th>
                    <span className="visually-hidden">Choose</span>
                  </th>
                  <th>Visit</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visits.map((visit) => (
                  <tr key={visit.id}>
                    <td>
                      <input
                        type="checkbox"
                        id={`visit-${visit.id}`}
                        name="visitIds"
                        value={visit.id}
                        checked={chosen.has(visit.id)}
                        onChange={(event) => toggle([visit.id], event.target.checked)}
                      />
                    </td>
                    <td className="cell-text">
                      <label htmlFor={`visit-${visit.id}`}><VisitDate lines={visit.when} /></label>
                    </td>
                    <td>
                      <span className={visit.done ? "badge badge-success" : "badge"}>{visit.done ? "Completed" : "Not completed"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {completing > 0 && (
              <p className="notice notice-warning" role="status">
                {completing === 1 ? "1 visit isn't completed yet and" : `${completing} visits aren't completed yet and`} will be marked complete.
              </p>
            )}
            <p aria-live="polite">
              {chosen.size === 1 ? "1 visit" : `${chosen.size} visits`}: <strong>{money(totals[chosen.size] ?? 0)}</strong>
            </p>
          </>
        )}
      </div>
      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        <SubmitButton disabled={chosen.size === 0}>Create Invoice</SubmitButton>
      </div>
    </form>
  );
}
