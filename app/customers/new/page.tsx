import { createCustomer } from "../actions";
import { CustomerForm } from "../CustomerForm";

export default function NewCustomerPage({ searchParams }: { searchParams: { saved?: string } }) {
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
      <CustomerForm action={createCustomer} cancelHref="/customers" submitLabel="Save Customer" />
    </main>
  );
}
