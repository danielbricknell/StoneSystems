"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { termsFrom } from "@/lib/payment-terms";
import { prisma } from "@/lib/prisma";
import { requireLevel } from "@/lib/permissions";
import { str } from "@/lib/form-data";

function customerData(formData: FormData) {
  const name = str(formData, "name");
  if (!name) throw new Error("Customer name is required");
  const terms = termsFrom(formData);
  if (!terms) throw new Error("Those payment terms aren't right");
  return {
    name,
    phone: str(formData, "phone"),
    email: str(formData, "email"),
    billingAddress: str(formData, "billingAddress"),
    notes: str(formData, "notes"),
    ...terms,
  };
}

export async function createCustomer(formData: FormData) {
  await requireLevel("customers", "edit");
  const data = customerData(formData);

  const label = str(formData, "propertyLabel");
  const accessNotes = str(formData, "accessNotes");
  const taxRateId = str(formData, "taxRateId");
  const address =
    str(formData, "propertyAddress") ?? (formData.get("sameAsBilling") === "on" ? data.billingAddress : null);

  const customer = await prisma.customer.create({
    data: {
      ...data,
      properties: label || address || accessNotes || taxRateId ? { create: { label, address, accessNotes, taxRateId } } : undefined,
    },
  });

  revalidatePath("/customers");
  redirect(formData.get("another") ? `/customers/new?saved=${customer.id}` : `/customers/${customer.id}`);
}

export async function updateCustomer(customerId: string, formData: FormData) {
  await requireLevel("customers", "edit");
  await prisma.customer.update({ where: { id: customerId }, data: customerData(formData) });
  revalidatePath("/customers", "layout");
  redirect(`/customers/${customerId}`);
}

/** Out of the lists and the forms (or back in); everything on record stays. */
export async function archiveCustomer(customerId: string, archived: boolean) {
  await requireLevel("customers", "edit");
  await prisma.customer.update({ where: { id: customerId }, data: { archivedAt: archived ? new Date() : null } });
  revalidatePath("/customers", "layout");
}

// Only for a customer entered by mistake: anyone with work on record stays.
export async function deleteCustomer(customerId: string) {
  await requireLevel("customers", "delete");
  await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUniqueOrThrow({
      where: { id: customerId },
      include: { _count: { select: { jobs: true, quotes: true, serviceRequests: true, invoices: true } } },
    });
    const { jobs, quotes, serviceRequests, invoices } = customer._count;
    if (jobs + quotes + serviceRequests + invoices > 0) {
      throw new Error("This customer has requests, quotes, jobs or invoices, so they can't be deleted.");
    }
    await tx.contactProperty.deleteMany({ where: { contact: { customerId } } });
    await tx.contact.deleteMany({ where: { customerId } });
    await tx.property.deleteMany({ where: { customerId } });
    await tx.customer.delete({ where: { id: customerId } });
  });
  revalidatePath("/customers", "layout");
  redirect("/customers");
}

// ---- Properties ---------------------------------------------------------------

function propertyData(formData: FormData) {
  return {
    label: str(formData, "label"),
    address: str(formData, "address"),
    accessNotes: str(formData, "accessNotes"),
    taxRateId: str(formData, "taxRateId"),
  };
}

export async function addProperty(customerId: string, formData: FormData) {
  await requireLevel("customers", "edit");
  const data = propertyData(formData);
  if (!data.label && !data.address) return; // nothing filled in
  await prisma.property.create({ data: { customerId, ...data } });
  revalidatePath(`/customers/${customerId}`);
}

export async function updateProperty(customerId: string, propertyId: string, formData: FormData) {
  await requireLevel("customers", "edit");
  await prisma.property.update({ where: { id: propertyId, customerId }, data: propertyData(formData) });
  revalidatePath("/customers", "layout");
  redirect(`/customers/${customerId}`);
}

export async function deleteProperty(customerId: string, propertyId: string) {
  await requireLevel("customers", "delete");
  await prisma.$transaction(async (tx) => {
    const property = await tx.property.findFirstOrThrow({
      where: { id: propertyId, customerId },
      include: { _count: { select: { jobs: true, quotes: true, serviceRequests: true, invoices: true } } },
    });
    if (property._count.jobs + property._count.quotes + property._count.serviceRequests + property._count.invoices > 0) {
      throw new Error("This property has jobs, quotes, requests or invoices, so it can't be deleted.");
    }
    await tx.contactProperty.deleteMany({ where: { propertyId } });
    await tx.property.delete({ where: { id: propertyId } });
  });
  revalidatePath("/customers", "layout");
  redirect(`/customers/${customerId}`);
}

// ---- Contacts -----------------------------------------------------------------

function contactData(formData: FormData) {
  const name = str(formData, "name");
  if (!name) throw new Error("Contact name is required");
  return {
    name,
    role: str(formData, "role"),
    phone: str(formData, "phone"),
    email: str(formData, "email"),
    isPrimary: formData.get("isPrimary") === "on",
  };
}

// Only this customer's own properties count.
async function chosenProperties(customerId: string, formData: FormData) {
  const ids = formData.getAll("propertyIds").filter((v): v is string => typeof v === "string");
  if (ids.length === 0) return [];
  const own = await prisma.property.findMany({ where: { customerId, id: { in: ids } }, select: { id: true } });
  return own.map((property) => ({ propertyId: property.id }));
}

export async function addContact(customerId: string, formData: FormData) {
  await requireLevel("customers", "edit");
  const properties = await chosenProperties(customerId, formData);
  await prisma.contact.create({
    data: { customerId, ...contactData(formData), contactProperties: { create: properties } },
  });
  revalidatePath(`/customers/${customerId}`);
}

export async function updateContact(customerId: string, contactId: string, formData: FormData) {
  await requireLevel("customers", "edit");
  const properties = await chosenProperties(customerId, formData);
  await prisma.contact.update({
    where: { id: contactId, customerId },
    data: { ...contactData(formData), contactProperties: { deleteMany: {}, create: properties } },
  });
  revalidatePath("/customers", "layout");
  redirect(`/customers/${customerId}`);
}

export async function deleteContact(customerId: string, contactId: string) {
  await requireLevel("customers", "edit");
  await prisma.$transaction([
    prisma.contactProperty.deleteMany({ where: { contactId, contact: { customerId } } }),
    prisma.contact.delete({ where: { id: contactId, customerId } }),
  ]);
  revalidatePath("/customers", "layout");
  redirect(`/customers/${customerId}`);
}
