import Link from "next/link";
import { TaxRateField } from "@/components/TaxRateField";
import { TermsField } from "@/components/TermsField";
import { NO_TERMS, termsLabel, type Terms } from "@/lib/payment-terms";
import { getSetting } from "@/lib/settings";
import { AddressField } from "./AddressField";

type CustomerValues = Terms & {
  name: string;
  phone: string | null;
  email: string | null;
  billingAddress: string | null;
  notes: string | null;
};

// New and Edit Customer. A new customer gets their first property here too,
// as on Jobber's New Client form.
export async function CustomerForm({
  customer,
  action,
  cancelHref,
  submitLabel,
}: {
  customer?: CustomerValues;
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
  submitLabel: string;
}) {
  const invoices = await getSetting("billing.invoices");
  return (
    <form action={action}>
      <div className="card stack">
        <p className="section-title">Customer details</p>
        <div className="field">
          <label htmlFor="name">Name *</label>
          <input id="name" name="name" required defaultValue={customer?.name} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="phone">Phone</label>
            <input id="phone" name="phone" type="tel" defaultValue={customer?.phone ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" defaultValue={customer?.email ?? ""} />
          </div>
        </div>
        <AddressField
          id="billingAddress"
          name="billingAddress"
          label="Billing address"
          defaultValue={customer?.billingAddress ?? ""}
        />
        <div className="form-grid">
          <TermsField value={customer ?? NO_TERMS} choices={invoices.termsChoices} empty={`Default (${termsLabel(invoices)})`} />
        </div>
        <div className="field">
          <label htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={3} defaultValue={customer?.notes ?? ""} />
        </div>
      </div>

      {!customer && (
        <div className="card stack">
          <p className="section-title">Property</p>
          <div className="field field-inline">
            <input id="sameAsBilling" name="sameAsBilling" type="checkbox" defaultChecked />
            <label htmlFor="sameAsBilling">Property address is the same as the billing address</label>
          </div>
          <div className="field">
            <label htmlFor="propertyLabel">Property name</label>
            <input id="propertyLabel" name="propertyLabel" placeholder="Main Office" />
          </div>
          <AddressField
            id="propertyAddress"
            name="propertyAddress"
            label="Property address (if different; it's used instead of the billing address)"
          />
          <div className="field">
            <label htmlFor="accessNotes">Property notes</label>
            <input id="accessNotes" name="accessNotes" placeholder="Gate code, parking, etc." />
          </div>
          <TaxRateField />
          <p className="meta">More properties and contacts can be added once the customer is saved.</p>
        </div>
      )}

      <div className="form-footer">
        <Link href={cancelHref} className="btn btn-secondary">
          Cancel
        </Link>
        {/* First in the code so pressing Enter means Save; shown last. */}
        <button type="submit" className="btn" style={{ order: 1 }}>
          {submitLabel}
        </button>
        {!customer && (
          <button type="submit" name="another" value="1" className="btn btn-secondary">
            Save and Create Another
          </button>
        )}
      </div>
    </form>
  );
}
