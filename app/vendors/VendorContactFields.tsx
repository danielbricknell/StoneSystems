import type { VendorContact } from "@prisma/client";

export function VendorContactFields({ contact }: { contact?: VendorContact }) {
  return (
    <div className="form-grid">
      <div className="field">
        <label htmlFor="contactName">Name *</label>
        <input id="contactName" name="name" required defaultValue={contact?.name} />
      </div>
      <div className="field">
        <label htmlFor="role">Role</label>
        <input id="role" name="role" placeholder="Sales" defaultValue={contact?.role ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="contactPhone">Phone</label>
        <input id="contactPhone" name="phone" type="tel" defaultValue={contact?.phone ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="contactEmail">Email</label>
        <input id="contactEmail" name="email" type="email" defaultValue={contact?.email ?? ""} />
      </div>
    </div>
  );
}
