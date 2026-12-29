import Link from "next/link";
import type { Vendor } from "@prisma/client";
import { AddressField } from "../customers/AddressField";

// New and Edit Vendor, laid out like the customer form.
export function VendorForm({
  vendor,
  action,
  cancelHref,
}: {
  vendor?: Vendor;
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
}) {
  return (
    <form action={action}>
      <div className="card stack">
        <p className="section-title">Vendor details</p>
        <div className="field">
          <label htmlFor="name">Name *</label>
          <input id="name" name="name" required maxLength={200} defaultValue={vendor?.name} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="phone">Phone</label>
            <input id="phone" name="phone" type="tel" defaultValue={vendor?.phone ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" defaultValue={vendor?.email ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" inputMode="url" defaultValue={vendor?.website ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="accountNumber">Account number</label>
            <input id="accountNumber" name="accountNumber" defaultValue={vendor?.accountNumber ?? ""} />
          </div>
        </div>
        <AddressField id="address" name="address" label="Address" defaultValue={vendor?.address ?? ""} />
        <div className="field">
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={3} defaultValue={vendor?.notes ?? ""} />
        </div>
        {!vendor && <p className="meta">Contacts and parts can be added once the vendor is saved.</p>}
      </div>

      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        {/* First in the code so pressing Enter means Save; shown last. */}
        <button type="submit" className="btn" style={{ order: 1 }}>
          Save Vendor
        </button>
        {!vendor && (
          <button type="submit" name="another" value="1" className="btn btn-secondary">
            Save and Create Another
          </button>
        )}
      </div>
    </form>
  );
}
