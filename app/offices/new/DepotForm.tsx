"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import Link from "next/link";
import { initialsOf, MAX_PREFIX_LENGTH } from "@/lib/tools";

type Technician = { id: string; fullName: string };

type DepotValues = { name: string; type: "office" | "vehicle"; address: string | null; assignedUserId: string | null; toolPrefix: string | null };

export function DepotForm({
  technicians,
  depot,
  action,
}: {
  technicians: Technician[];
  depot?: DepotValues;
  action: (last: string | null, formData: FormData) => Promise<string | null>;
}) {
  const [type, setType] = useState<"office" | "vehicle">(depot?.type ?? "office");
  const [problem, save] = useFormState(action, null);
  const initials = (userId: string) => initialsOf(technicians.find((tech) => tech.id === userId)?.fullName ?? "");
  const [driverId, setDriverId] = useState(depot?.assignedUserId ?? "");
  // A new vehicle's prefix follows its driver until someone types one. An
  // existing one's stays as it is, so the labels on its tools stay right.
  const [typed, setTyped] = useState(depot ? (depot.toolPrefix ?? "") : null);
  const prefix = typed ?? initials(driverId);

  return (
    <form action={save} className="card stack">
      {problem && (
        <p className="notice notice-danger" role="alert">
          {problem}
        </p>
      )}
      <div className="field">
        <label htmlFor="name">Name *</label>
        <input
          id="name"
          name="name"
          required
          defaultValue={depot?.name}
          placeholder={type === "vehicle" ? "Truck 4" : "Downtown Office"}
        />
      </div>

      <div className="field">
        <label htmlFor="type">Type *</label>
        <select
          id="type"
          name="type"
          required
          value={type}
          onChange={(event) => setType(event.target.value as "office" | "vehicle")}
        >
          <option value="office">Office</option>
          <option value="vehicle">Vehicle</option>
        </select>
      </div>

      {type === "office" ? (
        <div className="field">
          <label htmlFor="address">Address</label>
          <input id="address" name="address" defaultValue={depot?.address ?? ""} />
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="assignedUserId">Assigned technician</label>
            <select
              id="assignedUserId"
              name="assignedUserId"
              value={driverId}
              onChange={(event) => setDriverId(event.target.value)}
            >
              <option value="">Unassigned</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.fullName}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="toolPrefix">Tool number prefix</label>
            <input
              id="toolPrefix"
              name="toolPrefix"
              maxLength={MAX_PREFIX_LENGTH}
              value={prefix}
              placeholder={initials(driverId)}
              onChange={(event) => setTyped(event.target.value.toUpperCase())}
            />
            <span className="meta">
              Shown before the numbers of the tools kept in it, like {prefix || "AB"}-014. It stays the same when the
              driver changes.
            </span>
          </div>
        </>
      )}

      <div className="button-row">
        <button type="submit" className="btn">
          Save Office
        </button>
        <Link href="/offices" className="btn btn-secondary">
          Cancel
        </Link>
      </div>
    </form>
  );
}
