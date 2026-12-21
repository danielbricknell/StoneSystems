"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/permissions";
import { str } from "@/lib/form-data";
import { QBO_NAME_MAX, linkCustomer } from "@/lib/qbo-invoices";

const PATH = "/invoices/quickbooks-review";

/**
 * Links a reviewed customer to QuickBooks: an existing QuickBooks customer
 * ("Use this customer") or a new one with the legal name typed here.
 */
export async function reviewCustomer(customerId: string, formData: FormData) {
  await requirePermission("view_financials");
  const existingId = str(formData, "qboCustomerId");
  const legalName = str(formData, "legalName")?.replace(/\s+/g, " ").trim() ?? "";
  if (!existingId && (!legalName || legalName.length > QBO_NAME_MAX)) {
    redirect(`${PATH}?error=${encodeURIComponent(`Enter a legal name of up to ${QBO_NAME_MAX} characters.`)}#c-${customerId}`);
  }

  let message: string;
  try {
    const { pushed, failed } = await linkCustomer(
      customerId,
      existingId ? { id: existingId } : { createWithName: legalName },
    );
    message = `Linked. ${pushed} invoice${pushed === 1 ? "" : "s"} sent to QuickBooks${failed ? `, ${failed} couldn't be sent (see the invoice)` : ""}.`;
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const reason = raw.includes("Duplicate Name")
      ? `QuickBooks already has a customer, supplier or employee called "${legalName}". Use the matching customer, or enter a different name.`
      : raw;
    redirect(`${PATH}?error=${encodeURIComponent(reason.slice(0, 300))}#c-${customerId}`);
  }
  revalidatePath(PATH);
  revalidatePath("/invoices", "layout");
  revalidatePath(`/customers/${customerId}`);
  redirect(`${PATH}?done=${encodeURIComponent(message)}`);
}
