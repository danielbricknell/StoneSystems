"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { allows, isOn } from "@/lib/permission-rules";
import { requireAccess, requireOn } from "@/lib/permissions";
import { str } from "@/lib/form-data";
import { makeDefaultVendor, readPrice, removePartVendor, savePartVendor } from "@/lib/part-vendors";
import { BUNDLE_TYPE } from "@/lib/bundles";

function refresh() {
  revalidatePath("/vendors", "layout");
  revalidatePath("/inventory", "layout");
  revalidatePath("/expenses", "layout");
}

function vendorData(formData: FormData) {
  const name = str(formData, "name");
  if (!name) throw new Error("Vendor name is required");
  return {
    name,
    phone: str(formData, "phone"),
    email: str(formData, "email"),
    website: str(formData, "website"),
    address: str(formData, "address"),
    accountNumber: str(formData, "accountNumber"),
    notes: str(formData, "notes"),
  };
}

// Editing vendors comes with editing customers, for who can open the page.
const requireVendors = (level: "edit" | "delete") => requireAccess((a) => isOn(a, "vendors") && allows(a, "customers", level));

export async function createVendor(formData: FormData) {
  await requireVendors("edit");
  const vendor = await prisma.vendor.create({ data: vendorData(formData) });
  refresh();
  redirect(formData.get("another") ? `/vendors/new?saved=${vendor.id}` : `/vendors/${vendor.id}`);
}

export async function updateVendor(vendorId: string, formData: FormData) {
  await requireVendors("edit");
  await prisma.vendor.update({ where: { id: vendorId }, data: vendorData(formData) });
  refresh();
  redirect(`/vendors/${vendorId}`);
}

// Inactive vendors leave the dropdowns; their parts and expenses stay.
export async function setVendorActive(vendorId: string, active: boolean) {
  await requireVendors("edit");
  await prisma.vendor.update({ where: { id: vendorId }, data: { active } });
  refresh();
}

// Only for a vendor entered by mistake. The database refuses it too if a part
// (even one it was taken off, which still has its prices) or expense uses it.
export async function deleteVendor(vendorId: string) {
  await requireVendors("delete");
  const { _count } = await prisma.vendor.findUniqueOrThrow({
    where: { id: vendorId },
    include: { _count: { select: { parts: true, expenses: true } } },
  });
  if (_count.parts + _count.expenses > 0) {
    throw new Error("This vendor has parts or expenses, so it can't be deleted. Make it inactive instead.");
  }
  await prisma.vendor.delete({ where: { id: vendorId } });
  refresh();
  redirect("/vendors");
}

// ---- Contacts -----------------------------------------------------------------

function contactData(formData: FormData) {
  const name = str(formData, "name");
  if (!name) throw new Error("Contact name is required");
  return { name, role: str(formData, "role"), phone: str(formData, "phone"), email: str(formData, "email") };
}

export async function addVendorContact(vendorId: string, formData: FormData) {
  await requireVendors("edit");
  await prisma.vendorContact.create({ data: { vendorId, ...contactData(formData) } });
  revalidatePath("/vendors", "layout");
}

export async function updateVendorContact(vendorId: string, contactId: string, formData: FormData) {
  await requireVendors("edit");
  await prisma.vendorContact.update({ where: { id: contactId, vendorId }, data: contactData(formData) });
  revalidatePath("/vendors", "layout");
  redirect(`/vendors/${vendorId}`);
}

export async function deleteVendorContact(vendorId: string, contactId: string) {
  await requireVendors("edit");
  await prisma.vendorContact.delete({ where: { id: contactId, vendorId } });
  revalidatePath("/vendors", "layout");
  redirect(`/vendors/${vendorId}`);
}

// ---- The parts a vendor sells ---------------------------------------------------

type From = "part" | "vendor";
const pageFor = (from: From, itemId: string, vendorId: string) =>
  from === "vendor" ? `/vendors/${vendorId}` : `/inventory/${itemId}`;

// "Add vendor" on a part, or "Add part" on a vendor: the page's own side is
// given, the other is chosen in the form.
export async function addPartVendor(from: From, ownId: string, formData: FormData) {
  const session = await requireOn("products");
  const itemId = from === "part" ? ownId : str(formData, "itemId");
  const vendorId = from === "vendor" ? ownId : str(formData, "vendorId");
  const back = from === "part" ? `/inventory/${ownId}` : `/vendors/${ownId}`;
  if (!itemId || !vendorId) redirect(`${back}?vendorError=choose#part-vendors`);
  const price = readPrice(str(formData, "price"));
  if (price === "invalid") redirect(`${back}?vendorError=price#part-vendors`);

  const item = await prisma.inventoryItem.findUniqueOrThrow({ where: { id: itemId } });
  if (item.qboItemType === BUNDLE_TYPE) throw new Error("Bundles don't have vendors; the parts in them do.");
  await savePartVendor({
    itemId,
    vendorId,
    // Left blank, a vendor being added again keeps the price it had.
    price: price ?? undefined,
    makeDefault: formData.get("isDefault") === "on",
    userId: session.userId,
  });
  refresh();
  redirect(`${back}#part-vendors`);
}

export async function updatePartVendor(from: From, itemId: string, vendorId: string, formData: FormData) {
  const session = await requireOn("products");
  const price = readPrice(str(formData, "price"));
  if (price === "invalid") redirect(`/inventory/${itemId}/vendors/${vendorId}?from=${from}&error=price`);
  await savePartVendor({
    itemId,
    vendorId,
    price,
    makeDefault: formData.get("isDefault") === "on",
    userId: session.userId,
  });
  refresh();
  redirect(`${pageFor(from, itemId, vendorId)}#part-vendors`);
}

export async function makeDefault(itemId: string, vendorId: string) {
  await requireOn("products");
  await makeDefaultVendor(itemId, vendorId);
  refresh();
}

export async function takeOffPart(from: From, itemId: string, vendorId: string) {
  await requireOn("products");
  await removePartVendor(itemId, vendorId);
  refresh();
  redirect(`${pageFor(from, itemId, vendorId)}#part-vendors`);
}
