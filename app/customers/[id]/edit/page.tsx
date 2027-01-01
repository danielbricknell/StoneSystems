import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { updateCustomer } from "../../actions";
import { CustomerForm } from "../../CustomerForm";
import { pageLevel } from "@/lib/permissions";

export default async function EditCustomerPage({ params }: { params: { id: string } }) {
  await pageLevel("customers", "edit");
  const customer = await prisma.customer.findUnique({ where: { id: params.id } }).catch(() => null);
  if (!customer) notFound();

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Customer</h1>
      </div>
      <CustomerForm
        customer={customer}
        action={updateCustomer.bind(null, customer.id)}
        cancelHref={`/customers/${customer.id}`}
        submitLabel="Save Customer"
      />
    </main>
  );
}
