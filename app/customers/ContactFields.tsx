type Property = { id: string; label: string | null; address: string | null };
type ContactValues = {
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  propertyIds: string[];
};

export function ContactFields({ contact, properties }: { contact?: ContactValues; properties: Property[] }) {
  return (
    <>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="contactName">Name *</label>
          <input id="contactName" name="name" required defaultValue={contact?.name} />
        </div>
        <div className="field">
          <label htmlFor="role">Role</label>
          <input id="role" name="role" placeholder="Property Manager" defaultValue={contact?.role ?? ""} />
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
      <div className="field field-inline">
        <input id="isPrimary" name="isPrimary" type="checkbox" defaultChecked={contact?.isPrimary} />
        <label htmlFor="isPrimary">Billing contact (gets the invoices)</label>
      </div>
      {properties.length > 0 && (
        <fieldset className="fieldset">
          <legend>Only for these properties (none ticked = all)</legend>
          <div className="checkbox-list">
            {properties.map((property) => (
              <label key={property.id} className="field-inline">
                <input
                  type="checkbox"
                  name="propertyIds"
                  value={property.id}
                  aria-label={property.label ?? property.address ?? "Unlabeled property"}
                  defaultChecked={contact?.propertyIds.includes(property.id)}
                />{" "}
                {property.label ?? property.address ?? "Unlabeled property"}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
