import { createCustomer } from "../actions";
import { CustomerForm } from "../CustomerForm";
import { pageLevel } from "@/lib/permissions";

export default async function NewCustomerPage({ searchParams }: { searchParams: { saved?: string } }) {
  await pageLevel("customers", "edit");
  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Customer</h1>
      </div>
      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Customer saved. Add the next one below.
        </p>
      )}
      {/* Keyed by the customer just saved, so the form starts empty each time. */}
      <div key={searchParams.saved}>
        <CustomerForm action={createCustomer} cancelHref="/customers" submitLabel="Save Customer" />
      </div>
    </main>
  );
}
