import { getSetting } from "@/lib/settings";
import { saveCompanySettings } from "../actions";
import { pageAdmin } from "@/lib/permissions";

const FIELDS = [
  { name: "name", label: "Company name", required: true, type: "text", autoComplete: "organization" },
  { name: "phone", label: "Phone number", required: false, type: "tel", autoComplete: "tel" },
  { name: "website", label: "Website URL", required: false, type: "url", autoComplete: "url" },
  { name: "email", label: "Email address", required: false, type: "email", autoComplete: "email" },
] as const;

const ADDRESS_FIELDS = [
  { name: "street1", label: "Street 1", autoComplete: "address-line1" },
  { name: "street2", label: "Street 2", autoComplete: "address-line2" },
  { name: "city", label: "City", autoComplete: "address-level2" },
  { name: "state", label: "State", autoComplete: "address-level1" },
  { name: "zip", label: "Zip code", autoComplete: "postal-code" },
] as const;

export default async function CompanySettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const company = await getSetting("company.details");

  return (
    <>
      <div className="page-header">
        <h1>Company Settings</h1>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Company details saved.
        </p>
      )}
      {searchParams.error === "name" && (
        <p className="notice notice-danger" role="alert">
          The company name can&apos;t be empty.
        </p>
      )}

      <form action={saveCompanySettings} className="card stack">
        <p className="section-title">Company details</p>
        {FIELDS.map((field) => (
          <div className="field" key={field.name}>
            <label htmlFor={`company-${field.name}`}>{field.label}</label>
            <input
              id={`company-${field.name}`}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              required={field.required}
              defaultValue={company[field.name]}
            />
          </div>
        ))}
        <p className="section-title">Address</p>
        <div className="form-grid">
          {ADDRESS_FIELDS.map((field) => (
            <div className="field" key={field.name}>
              <label htmlFor={`company-${field.name}`}>{field.label}</label>
              <input
                id={`company-${field.name}`}
                name={field.name}
                autoComplete={field.autoComplete}
                defaultValue={company[field.name]}
              />
            </div>
          ))}
        </div>
        <p className="meta">
          Used on customer-facing documents and as the name in the browser tab.
        </p>
        <div>
          <button type="submit" className="btn">
            Save
          </button>
        </div>
      </form>
    </>
  );
}
