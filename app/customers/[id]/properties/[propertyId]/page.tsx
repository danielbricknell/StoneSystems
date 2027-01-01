import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TaxRateField } from "@/components/TaxRateField";
import { ConfirmButton } from "@/components/ConfirmButton";
import { AddressField } from "../../../AddressField";
import { deleteProperty, updateProperty } from "../../../actions";
import { pageLevel } from "@/lib/permissions";

export default async function EditPropertyPage({ params }: { params: { id: string; propertyId: string } }) {
  await pageLevel("customers", "edit");
  const property = await prisma.property
    .findFirst({
      where: { id: params.propertyId, customerId: params.id },
      include: { customer: true, _count: { select: { jobs: true, quotes: true, serviceRequests: true } } },
    })
    .catch(() => null);
  if (!property) notFound();
  const used = property._count.jobs + property._count.quotes + property._count.serviceRequests > 0;
  const back = `/customers/${property.customerId}`;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Property</h1>
      </div>
      <p className="meta">For {property.customer.name}</p>
      <form action={updateProperty.bind(null, property.customerId, property.id)}>
        <div className="card stack">
          <div className="field">
            <label htmlFor="label">Property name</label>
            <input id="label" name="label" defaultValue={property.label ?? ""} />
          </div>
          <AddressField id="address" name="address" label="Address" defaultValue={property.address ?? ""} />
          <div className="field">
            <label htmlFor="accessNotes">Property notes</label>
            <textarea id="accessNotes" name="accessNotes" rows={2} defaultValue={property.accessNotes ?? ""} />
          </div>
          <TaxRateField value={property.taxRateId} />
        </div>
        <div className="form-footer">
          <Link href={back} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Property
          </button>
        </div>
      </form>
      {used ? (
        <p className="meta">This property can&apos;t be deleted because it has jobs, quotes or requests.</p>
      ) : (
        <ConfirmButton
          action={deleteProperty.bind(null, property.customerId, property.id)}
          label="Delete Property"
          question="Delete this property?"
        />
      )}
    </main>
  );
}
