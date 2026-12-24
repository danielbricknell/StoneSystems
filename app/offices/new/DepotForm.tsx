"use client";

import { useState } from "react";
import Link from "next/link";

type Technician = { id: string; fullName: string };

type DepotValues = { name: string; type: "office" | "vehicle"; address: string | null; assignedUserId: string | null };

export function DepotForm({
  technicians,
  depot,
  action,
}: {
  technicians: Technician[];
  depot?: DepotValues;
  action: (formData: FormData) => Promise<void>;
}) {
  const [type, setType] = useState<"office" | "vehicle">(depot?.type ?? "office");

  return (
    <form action={action} className="card stack">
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
        <div className="field">
          <label htmlFor="assignedUserId">Assigned technician</label>
          <select id="assignedUserId" name="assignedUserId" defaultValue={depot?.assignedUserId ?? ""}>
            <option value="">Unassigned</option>
            {technicians.map((tech) => (
              <option key={tech.id} value={tech.id}>
                {tech.fullName}
              </option>
            ))}
          </select>
        </div>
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
