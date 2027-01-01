import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ConfirmButton } from "@/components/ConfirmButton";
import { ContactFields } from "../../../ContactFields";
import { deleteContact, updateContact } from "../../../actions";
import { pageLevel } from "@/lib/permissions";

export default async function EditContactPage({ params }: { params: { id: string; contactId: string } }) {
  await pageLevel("customers", "edit");
  const contact = await prisma.contact
    .findFirst({
      where: { id: params.contactId, customerId: params.id },
      include: {
        customer: { include: { properties: { orderBy: { createdAt: "asc" } } } },
        contactProperties: true,
      },
    })
    .catch(() => null);
  if (!contact) notFound();

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Contact</h1>
      </div>
      <p className="meta">For {contact.customer.name}</p>
      <form action={updateContact.bind(null, contact.customerId, contact.id)}>
        <div className="card stack">
          <ContactFields
            contact={{ ...contact, propertyIds: contact.contactProperties.map((cp) => cp.propertyId) }}
            properties={contact.customer.properties}
          />
        </div>
        <div className="form-footer">
          <Link href={`/customers/${contact.customerId}`} className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn">
            Save Contact
          </button>
        </div>
      </form>
      <ConfirmButton
        action={deleteContact.bind(null, contact.customerId, contact.id)}
        label="Delete Contact"
        question="Delete this contact?"
      />
    </main>
  );
}
