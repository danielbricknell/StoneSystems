import { createVendor } from "../actions";
import { VendorForm } from "../VendorForm";
import { allows, isOn } from "@/lib/permission-rules";
import { pageAccess } from "@/lib/permissions";

export default async function NewVendorPage({ searchParams }: { searchParams: { saved?: string } }) {
  await pageAccess((a) => isOn(a, "vendors") && allows(a, "customers", "edit"));
  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Vendor</h1>
      </div>
      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Vendor saved. Add the next one below.
        </p>
      )}
      {/* Keyed by the vendor just saved, so the form starts empty each time. */}
      <div key={searchParams.saved}>
        <VendorForm action={createVendor} cancelHref="/vendors" />
      </div>
    </main>
  );
}
