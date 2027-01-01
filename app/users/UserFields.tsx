import type { Access } from "@/lib/permission-rules";
import { PermissionFields } from "./PermissionFields";

type Option = { id: string; name: string };
type UserValues = { fullName: string; email: string; phone: string | null; depotId: string; laborCostPerHour: number | null };

export function UserFields({ user, depots, access, self }: { user?: UserValues; depots: Option[]; access: Access; self?: boolean }) {
  return (
    <>
      <div className="field">
        <label htmlFor="fullName">Name *</label>
        <input id="fullName" name="fullName" required defaultValue={user?.fullName} />
      </div>
      <div className="field">
        <label htmlFor="email">Email *</label>
        <input id="email" name="email" type="email" required defaultValue={user?.email} />
      </div>
      <div className="field">
        <label htmlFor="phone">Phone</label>
        <input id="phone" name="phone" type="tel" defaultValue={user?.phone ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="password">{user ? "New password (leave empty to keep the current one)" : "Password *"}</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required={!user}
          minLength={8}
        />
      </div>
      <div className="field">
        <label htmlFor="depotId">Home Office *</label>
        <select id="depotId" name="depotId" required defaultValue={user?.depotId}>
          {depots.map((depot) => (
            <option key={depot.id} value={depot.id}>
              {depot.name}
            </option>
          ))}
        </select>
        <span className="meta">The Schedule groups the team by this.</span>
      </div>
      <div className="field">
        <label htmlFor="laborCostPerHour">Labor cost per hour</label>
        <input
          id="laborCostPerHour"
          name="laborCostPerHour"
          type="number"
          min="0"
          step="0.01"
          defaultValue={user?.laborCostPerHour ?? ""}
        />
        <span className="meta">
          What an hour of their time costs the business: pay, tool allowance and so on. Shown only as labor cost on
          jobs, to people who can see the figures. A change counts for time logged from then on.
        </span>
      </div>
      <PermissionFields access={access} self={self} />
    </>
  );
}
