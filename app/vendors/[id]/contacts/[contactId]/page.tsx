import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ConfirmButton } from "@/components/ConfirmButton";
import { VendorContactFields } from "../../../VendorContactFields";
import { deleteVendorContact, updateVendorContact } from "../../../actions";
import { allows, isOn } from "@/lib/permission-rules";
import { pageAccess } from "@/lib/permissions";

export default async function EditVendorContactPage({ params }: { params: { id: string; contactId: string } }) {
  await pageAccess((a) => isOn(a, "vendors") && allows(a, "customers", "edit"));
  const contact = await prisma.vendorContact
    .findFirst({ where: { id: params.contactId, vendorId: params.id }, include: { vendor: true } })
    .catch(() => null);
  if (!contact) notFound();

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Contact</h1>
      </div>
      <p className="meta">For {contact.vendor.name}</p>
      <form action={updateVendorContact.bind(null, contact.vendorId, contact.id)}>
        <div className="card stack">
          <VendorContactFields contact={contact} />
        </div>
        <div className="form-footer">
          <Link href={`/vendors/${contact.vendorId}`} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Contact
          </button>
        </div>
      </form>
      <ConfirmButton
        action={deleteVendorContact.bind(null, contact.vendorId, contact.id)}
        label="Delete Contact"
        question="Delete this contact?"
      />
    </main>
  );
}
