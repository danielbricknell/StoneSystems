"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { termsFrom } from "@/lib/payment-terms";
import { prisma } from "@/lib/prisma";
import { disconnect, fetchCompanyName, getConnection } from "@/lib/qbo";
import { syncItemsFromQuickBooks } from "@/lib/qbo-items";
import { syncPaymentsFromQuickBooks } from "@/lib/qbo-payments";
import { DELETE_INVENTORY_PHRASE, getSetting, lockTaxRates, setSetting } from "@/lib/settings";
import { NUMBERED, nextNumber, setNextNumber } from "@/lib/record-numbers";
import { runBackup } from "@/lib/backup";
import { requireAdmin } from "@/lib/permissions";
import { readCount } from "@/lib/supplies";
import { keepSupplyNames } from "@/lib/supply-records";


// ---- QuickBooks connection --------------------------------------------------

// Only forgets the connection. Inventory and every other synced record stay
// exactly as they are.
export async function disconnectQuickBooks() {
  await requireAdmin();
  await disconnect();
  redirect("/settings/quickbooks?disconnected=1");
}

// Makes a real API call (refreshing the token if needed) to prove the
// connection works, and refreshes the stored company name.
export async function testQuickBooks() {
  await requireAdmin();
  let query = "tested=1";
  try {
    const name = await fetchCompanyName();
    const connection = await getConnection();
    if (connection && name) {
      await prisma.qboConnection.update({ where: { id: connection.id }, data: { companyName: name } });
    }
  } catch (err) {
    console.error("QuickBooks test failed:", err);
    query = "error=test";
  }
  redirect(`/settings/quickbooks?${query}`);
}

// ---- QuickBooks items ---------------------------------------------------------

export async function saveItemImportSettings(formData: FormData) {
  const session = await requireAdmin();
  const types = formData.getAll("importTypes").map(String);
  await setSetting("qbo.items.importTypes", types, session.userId);
  // The account pickers only show while QuickBooks is connected; keep the
  // saved choice when they weren't on the page.
  if (formData.has("account-income")) {
    await setSetting(
      "qbo.items.accounts",
      {
        income: formData.get("account-income") || null,
        expense: formData.get("account-expense") || null,
        asset: formData.get("account-asset") || null,
        adjustment: formData.get("account-adjustment") || null,
      },
      session.userId,
    );
  }
  redirect("/settings/quickbooks?saved=1");
}

// ---- QuickBooks invoices -------------------------------------------------------

export async function saveInvoicePushSettings(formData: FormData) {
  const session = await requireAdmin();
  const current = await getSetting("qbo.invoices");
  await setSetting(
    "qbo.invoices",
    {
      enabled: formData.get("enabled") === "on",
      // The pickers only show while QuickBooks answers; keep the saved choice otherwise.
      itemId: formData.has("itemId") ? formData.get("itemId") || null : current.itemId,
      taxCodeId: formData.has("taxCodeId") ? formData.get("taxCodeId") || null : current.taxCodeId,
    },
    session.userId,
  );
  revalidatePath("/invoices", "layout");
  redirect("/settings/quickbooks?invoicesSaved=1#invoices");
}

export async function syncPaymentsNow() {
  await requireAdmin();
  const summary = await syncPaymentsFromQuickBooks();
  revalidatePath("/invoices", "layout");
  revalidatePath("/payments");
  redirect(`/settings/quickbooks?${summary.ok ? "paymentsSynced=1" : "error=payments"}#invoices`);
}

export async function syncItemsNow() {
  const session = await requireAdmin();
  const summary = await syncItemsFromQuickBooks(session.userId);
  revalidatePath("/inventory");
  redirect(`/settings/quickbooks?${summary.ok ? "synced=1" : "error=sync"}`);
}

// ---- Inventory -------------------------------------------------------------------

export async function saveInventorySettings(formData: FormData) {
  const session = await requireAdmin();
  const threshold = Number(formData.get("lowStockThreshold"));
  if (!Number.isFinite(threshold) || threshold < 0) {
    redirect("/settings/products-services?error=threshold");
  }
  await setSetting("inventory.lowStockThreshold", threshold, session.userId);
  revalidatePath("/inventory");
  redirect("/settings/products-services?saved=1");
}

// ---- Danger zone -------------------------------------------------------------------

// Deletes every inventory item, behind a typed phrase and the admin's own
// password. Quote, job and invoice line items keep their description and price; only
// their link to the catalog item is cleared.
export async function deleteAllInventory(formData: FormData) {
  const session = await requireAdmin();

  if (String(formData.get("phrase") ?? "").trim() !== DELETE_INVENTORY_PHRASE) {
    redirect("/settings/danger-zone?error=phrase");
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  const password = String(formData.get("password") ?? "");
  const valid =
    !!user?.passwordHash && user.active && (await bcrypt.compare(password, user.passwordHash));
  if (!valid) redirect("/settings/danger-zone?error=password");

  const deleted = await prisma.$transaction(async (tx) => {
    await tx.quoteLineItem.updateMany({
      where: { inventoryItemId: { not: null } },
      data: { inventoryItemId: null },
    });
    await tx.jobLineItem.updateMany({
      where: { inventoryItemId: { not: null } },
      data: { inventoryItemId: null },
    });
    await tx.invoiceLineItem.updateMany({
      where: { inventoryItemId: { not: null } },
      data: { inventoryItemId: null },
    });
    await keepSupplyNames(tx);
    const result = await tx.inventoryItem.deleteMany({});
    return result.count;
  });

  console.warn(`All inventory deleted (${deleted} items) by ${session.email}`);
  revalidatePath("/inventory");
  redirect(`/settings/danger-zone?deleted=${deleted}`);
}

// ---- Company -------------------------------------------------------------------

export async function saveCompanySettings(formData: FormData) {
  const session = await requireAdmin();
  const fields = ["name", "phone", "email", "website", "street1", "street2", "city", "state", "zip"];
  const details = Object.fromEntries(fields.map((f) => [f, String(formData.get(f) ?? "")]));
  if (!details.name.trim()) redirect("/settings/company?error=name");
  await setSetting("company.details", details, session.userId);
  revalidatePath("/", "layout");
  redirect("/settings/company?saved=1");
}

// ---- Billing & Taxes --------------------------------------------------------

export async function saveTaxRates(formData: FormData) {
  const session = await requireAdmin();
  const names = formData.getAll("rateName").map((v) => String(v).trim());
  const values = formData.getAll("rateValue").map(String);
  const defaultRow = String(formData.get("defaultId") ?? "");
  let defaultId: string | null = null;
  const rates = formData.getAll("rateId").map(String).flatMap((row, i) => {
    if (!names[i]) {
      // A new row with only a rate is a slip; an old one without a name is being removed.
      return row.startsWith("new-") && values[i] ? [{ id: row, name: "", rate: NaN, parts: [] as number[] }] : [];
    }
    const id = row.startsWith("new-") ? crypto.randomUUID() : row;
    if (row === defaultRow) defaultId = id;
    // "4.75 + 2 + 0.5": the parts of a rate, or just the one number.
    const parts = values[i].split("+").map((part) => (part.trim() === "" ? NaN : Number(part)));
    const rate = Math.round(parts.reduce((sum, part) => sum + part, 0) * 10_000) / 10_000;
    return [{ id, name: names[i], rate: parts.some((part) => part < 0) ? NaN : rate, parts }];
  });
  const inForm = new Set(formData.getAll("rateId").map(String));
  const problem = await prisma.$transaction(async (tx) => {
    await lockTaxRates(tx); // the copy from Jobber adds rates too
    const before = (await getSetting("billing.taxRates", tx)).rates;
    // Rates added since this page was opened stay.
    const all = [...rates, ...before.filter((rate) => !inForm.has(rate.id))];
    const removed = before.filter((rate) => !all.some((r) => r.id === rate.id)).map((rate) => rate.id);
    // Without its rate a property would quietly get the default.
    if (removed.length > 0 && (await tx.property.count({ where: { taxRateId: { in: removed } } })) > 0) return "tax-used";
    return setSetting("billing.taxRates", { rates: all, defaultId }, session.userId, tx).then(() => null, () => "tax");
  });
  redirect(`/settings/billing?${problem ? `error=${problem}` : "saved=tax"}`);
}

export async function saveRecurringSettings(formData: FormData) {
  const session = await requireAdmin();
  try {
    await setSetting("billing.recurring", { type: formData.get("type"), frequency: formData.get("frequency") }, session.userId);
  } catch {
    redirect("/settings/billing?error=recurring");
  }
  redirect("/settings/billing?saved=recurring");
}

export async function saveInvoiceSettings(formData: FormData) {
  const session = await requireAdmin();
  try {
    const terms = termsFrom(formData);
    await setSetting(
      "billing.invoices",
      {
        ...terms,
        termsChoices: String(formData.get("termsChoices") ?? ""),
        message: formData.get("message"),
        scheduleSplit: String(formData.get("scheduleSplit") ?? ""),
        paymentName: formData.get("paymentName"),
      },
      session.userId,
    );
  } catch {
    redirect("/settings/billing?error=invoices");
  }
  redirect("/settings/billing?saved=invoices");
}

const lines = (formData: FormData, key: string) => String(formData.get(key) ?? "").split(/\r?\n/);

export async function savePaymentMethods(formData: FormData) {
  const session = await requireAdmin();
  try {
    await setSetting("billing.paymentMethods", lines(formData, "methods"), session.userId);
  } catch {
    redirect("/settings/billing?error=methods");
  }
  redirect("/settings/billing?saved=methods");
}

export async function saveNextNumbers(formData: FormData) {
  await requireAdmin();
  let ok = true;
  for (const kind of NUMBERED) {
    const next = Number(formData.get(kind));
    if (next !== (await nextNumber(kind)) && !(await setNextNumber(kind, next))) ok = false;
  }
  redirect(`/settings/billing?${ok ? "saved" : "error"}=numbers`);
}

// ---- Timesheets -------------------------------------------------------------

export async function saveTimeCategories(formData: FormData) {
  const session = await requireAdmin();
  await setSetting("timesheets.categories", lines(formData, "categories"), session.userId);
  revalidatePath("/time", "layout");
  redirect("/settings/timesheets?saved=1");
}

// ---- Schedule ---------------------------------------------------------------

export async function saveScheduleSettings(formData: FormData) {
  const session = await requireAdmin();
  try {
    await setSetting(
      "schedule.view",
      {
        weekStartsOn: formData.get("weekStartsOn"),
        dayStartHour: formData.get("dayStartHour"),
        dayEndHour: formData.get("dayEndHour"),
        visitStart: formData.get("visitStart"),
        visitMinutes: formData.get("visitMinutes"),
        recurringMonths: formData.get("recurringMonths"),
      },
      session.userId,
    );
  } catch {
    redirect("/settings/schedule?error=1");
  }
  revalidatePath("/schedule");
  redirect("/settings/schedule?saved=1");
}

// ---- Offline working --------------------------------------------------------

export async function saveOfflineSettings(formData: FormData) {
  const session = await requireAdmin();
  try {
    await setSetting(
      "offline.fieldWork",
      {
        enabled: formData.get("enabled") === "on",
        daysBack: formData.get("daysBack"),
        daysAhead: formData.get("daysAhead"),
        includePhones: formData.get("includePhones") === "on",
        refreshMinutes: formData.get("refreshMinutes"),
      },
      session.userId,
    );
  } catch {
    redirect("/settings/offline?error=1");
  }
  revalidatePath("/", "layout");
  redirect("/settings/offline?saved=1");
}

// ---- Backups ---------------------------------------------------------------------

export async function saveBackupSettings(formData: FormData) {
  const session = await requireAdmin();
  try {
    await setSetting(
      "backups",
      { enabled: formData.get("enabled") === "on", retentionDays: Number(formData.get("retentionDays")) },
      session.userId,
    );
  } catch {
    redirect("/settings/backups?error=retention");
  }
  redirect("/settings/backups?saved=1");
}

export async function backUpNow() {
  const session = await requireAdmin();
  const status = await runBackup("manual", session.userId);
  redirect(`/settings/backups?${status.ok ? "backedUp=1" : "error=backup"}`);
}

// ---- Employee Hub -----------------------------------------------------------

export async function saveHubSettings(formData: FormData) {
  const session = await requireAdmin();
  const alertBelow = readCount(String(formData.get("supplyAlertBelow") ?? ""));
  const types = lines(formData, "needTypes").filter((type) => type.trim());
  if (alertBelow === null || types.length === 0) redirect("/settings/hub?error=1");
  await setSetting("hub.companyToolPrefix", String(formData.get("companyToolPrefix") ?? ""), session.userId);
  await setSetting("hub.supplyAlertBelow", alertBelow, session.userId);
  await setSetting("hub.needTypes", types, session.userId);
  const ticked = formData.getAll("alert");
  const listed = formData.getAll("alertListed");
  // Who isn't listed now, like someone deactivated for a while, keeps their choice.
  const unlisted = (await getSetting("hub.urgentEmailSkip")).filter((id) => !listed.includes(id));
  await setSetting("hub.urgentEmailSkip", [...unlisted, ...listed.filter((id) => !ticked.includes(id))], session.userId);
  revalidatePath("/", "layout");
  redirect("/settings/hub?saved=1");
}

// ---- Emails ------------------------------------------------------------------

export async function saveEmailSettings(formData: FormData) {
  const session = await requireAdmin();
  const text = (key: string) => String(formData.get(key) ?? "");
  const sending = { mode: text("mode"), testAddresses: text("testAddresses"), from: text("from"), replyTo: text("replyTo") };
  // Everything or nothing, so a mistake in one box can't leave half of it saved.
  const saved = await prisma
    .$transaction(async (tx) => {
      await setSetting("email.sending", sending, session.userId, tx);
      for (const key of ["email.quote", "email.quoteApproved", "email.quoteNotice", "email.urgentNeed"] as const) {
        await setSetting(key, { subject: text(`${key}.subject`), heading: text(`${key}.heading`), message: text(`${key}.message`) }, session.userId, tx);
      }
      const approval = { requireSignature: formData.get("requireSignature") === "on", allowChanges: formData.get("allowChanges") === "on" };
      await setSetting("quotes.approval", approval, session.userId, tx);
      return true;
    })
    .catch((err) => {
      console.error("Email settings not saved:", err);
      return false;
    });
  revalidatePath("/quotes", "layout");
  redirect(`/settings/communication?${saved ? "saved" : "error"}=1`);
}
