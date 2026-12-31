// Sends invoices (and the customers they belong to) to QuickBooks. Server-only.
//
// - Mark as Sent creates the invoice in QuickBooks. It doesn't email the
//   customer: the team sends it from QuickBooks with its payment link.
// - A customer is only ever created in QuickBooks from Invoices → QuickBooks
//   review, with a legal name someone has checked. Until then their invoices
//   wait ("needs_review").
// - Links remember the QuickBooks company (realm). A link to another company,
//   e.g. the test sandbox, counts as no link.
// - A failure never undoes anything here: the reason is kept on the invoice
//   (qboSyncError) and the push can be retried.

import { formatCalendarDate } from "./time";
import { prisma } from "./prisma";
import { getConnection, qboFetch } from "./qbo";
import { getSetting } from "./settings";
import { toNumber, totalsFor } from "./totals";
import { pushPendingPayments } from "./qbo-payments";
import { copiedIds, isCopiedInvoice } from "./testing/copied"; // TESTING

export type PushResult = "pushed" | "needs_review" | "off" | "not_connected" | "failed";

// QuickBooks' limit on a customer's display name.
export const QBO_NAME_MAX = 100;

type Link = { qboId: string | null; qboRealmId: string | null };

export function customerLinked(customer: Link, realmId: string): boolean {
  return Boolean(customer.qboId) && customer.qboRealmId === realmId;
}

const query = <T>(sql: string) => qboFetch<{ QueryResponse?: T }>(`/query?query=${encodeURIComponent(sql)}`);
const quote = (text: string) => text.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500);

// ---- Items and tax ------------------------------------------------------------

type QboRefItem = { Id: string; Name: string; Type: string; Active?: boolean };

/** The QuickBooks item for lines that have none: the setting, else "Services", else the first Service item. */
async function fallbackItemId(): Promise<string> {
  const { itemId } = await getSetting("qbo.invoices");
  if (itemId) return itemId;
  const data = await query<{ Item?: QboRefItem[] }>(
    "SELECT Id, Name, Type FROM Item WHERE Type = 'Service' AND Active = true MAXRESULTS 200",
  );
  const items = data.QueryResponse?.Item ?? [];
  const named = items.find((item) => item.Name.toLowerCase() === "services");
  const chosen = named ?? items[0];
  if (!chosen) throw new Error("QuickBooks has no Service item to use for typed-in lines. Pick one in Settings → QuickBooks.");
  return chosen.Id;
}

/** The QuickBooks tax code for taxed invoices: the setting, else the company's default. */
async function taxCodeId(): Promise<string | null> {
  const { taxCodeId: chosen } = await getSetting("qbo.invoices");
  if (chosen) return chosen;
  const prefs = await qboFetch<{ Preferences?: { TaxPrefs?: { TaxGroupCodeRef?: { value?: string } } } }>("/preferences");
  return prefs.Preferences?.TaxPrefs?.TaxGroupCodeRef?.value ?? null;
}

export type QboChoice = { id: string; name: string };

/** Items and tax codes to choose from in Settings → QuickBooks. */
export async function invoiceSettingChoices(): Promise<{ items: QboChoice[]; taxCodes: QboChoice[] }> {
  const [items, codes] = await Promise.all([
    query<{ Item?: QboRefItem[] }>(
      "SELECT Id, Name, Type FROM Item WHERE Type IN ('Service', 'NonInventory') AND Active = true MAXRESULTS 1000",
    ),
    query<{ TaxCode?: { Id: string; Name: string; Active?: boolean }[] }>("SELECT * FROM TaxCode"),
  ]);
  return {
    items: (items.QueryResponse?.Item ?? []).map((i) => ({ id: i.Id, name: i.Name })).sort((a, b) => a.name.localeCompare(b.name)),
    // TAX and NON are line markers, not codes an invoice can use.
    taxCodes: (codes.QueryResponse?.TaxCode ?? [])
      .filter((c) => /^\d+$/.test(c.Id) && c.Active !== false)
      .map((c) => ({ id: c.Id, name: c.Name })),
  };
}

// ---- Invoices -----------------------------------------------------------------

async function loadInvoice(invoiceId: string) {
  return prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: {
      lineItems: { orderBy: { createdAt: "asc" }, include: { inventoryItem: true } },
      customer: true,
    },
  });
}

type LoadedInvoice = Awaited<ReturnType<typeof loadInvoice>>;

/** The QuickBooks invoice for one of ours. Amounts are the app's, to the cent. */
async function invoiceBody(invoice: LoadedInvoice, realmId: string) {
  const totals = totalsFor(invoice.lineItems, invoice);
  let fallback: string | null = null;
  const lines: object[] = [];
  for (const line of invoice.lineItems) {
    const item = line.inventoryItem;
    let itemId = item && item.qboItemId && item.qboRealmId === realmId && item.qboItemType !== "Group" ? item.qboItemId : null;
    if (!itemId) itemId = fallback ??= await fallbackItemId();
    const amount = toNumber(line.lineTotal);
    const qty = toNumber(line.quantity);
    const unitPrice = toNumber(line.unitPrice);
    lines.push({
      DetailType: "SalesItemLineDetail",
      Amount: amount,
      Description: line.serviceDate ? `${line.description}\nService date: ${formatCalendarDate(line.serviceDate, { dateStyle: "medium" })}` : line.description,
      SalesItemLineDetail: {
        ItemRef: { value: itemId },
        Qty: qty,
        // QuickBooks checks Amount = Qty × UnitPrice; a rounded line total would fail that.
        UnitPrice: qty && Math.round(qty * unitPrice * 100) !== Math.round(amount * 100) ? amount / qty : unitPrice,
        TaxCodeRef: { value: line.taxable ? "TAX" : "NON" },
      },
    });
  }
  if (totals.discount > 0) {
    lines.push({
      DetailType: "DiscountLineDetail",
      Amount: totals.discount,
      DiscountLineDetail: { PercentBased: false },
    });
  }
  const taxCode = totals.tax > 0 ? await taxCodeId() : null;
  return {
    CustomerRef: { value: invoice.customer.qboId! },
    DocNumber: String(invoice.number),
    ...(invoice.issueDate ? { TxnDate: invoice.issueDate } : {}),
    ...(invoice.dueDate ? { DueDate: invoice.dueDate } : {}),
    ...(invoice.message ? { CustomerMemo: { value: invoice.message.slice(0, 1000) } } : {}),
    PrivateNote: `Stone Systems invoice #${invoice.number}${invoice.subject ? ` (${invoice.subject})` : ""}`.slice(0, 4000),
    Line: lines,
    // The app's tax amount, so QuickBooks' total is the app's total.
    TxnTaxDetail: taxCode ? { TxnTaxCodeRef: { value: taxCode }, TotalTax: totals.tax } : { TotalTax: 0 },
  };
}

type QboInvoice = { Id: string; SyncToken: string; TotalAmt?: number; DocNumber?: string };

async function readQboInvoice(id: string) {
  return (await qboFetch<{ Invoice: QboInvoice }>(`/invoice/${id}`)).Invoice;
}

/**
 * Creates the invoice in QuickBooks, or brings the one already there up to
 * date. Never throws: a failure is kept on the invoice for Retry.
 */
export async function pushInvoice(invoiceId: string): Promise<PushResult> {
  const settings = await getSetting("qbo.invoices");
  if (!settings.enabled) return "off";
  const connection = await getConnection();
  if (!connection) return "not_connected";

  const invoice = await loadInvoice(invoiceId);
  if (invoice.status === "draft" || invoice.status === "void") return "off";
  if (await isCopiedInvoice(invoiceId)) return "off"; // TESTING
  const { customer } = invoice;
  if (!customerLinked(customer, connection.realmId)) {
    await prisma.customer.update({ where: { id: customer.id }, data: { qboSyncStatus: "pending" } });
    await prisma.invoice.update({ where: { id: invoiceId }, data: { qboSyncError: null } });
    return "needs_review";
  }

  try {
    const body = await invoiceBody(invoice, connection.realmId);
    const existing = invoice.qboInvoiceId && invoice.qboRealmId === connection.realmId ? invoice.qboInvoiceId : null;
    let saved: QboInvoice;
    if (existing) {
      const current = await readQboInvoice(existing);
      saved = (
        await qboFetch<{ Invoice: QboInvoice }>("/invoice", {
          method: "POST",
          body: { ...body, Id: existing, SyncToken: current.SyncToken },
        })
      ).Invoice;
    } else {
      saved = (await qboFetch<{ Invoice: QboInvoice }>("/invoice", { method: "POST", body })).Invoice;
    }
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { qboInvoiceId: saved.Id, qboRealmId: connection.realmId, syncedAt: new Date(), qboSyncError: null },
    });
    // Payments recorded here while the invoice wasn't in QuickBooks yet.
    await pushPendingPayments(invoiceId);
    return "pushed";
  } catch (err) {
    console.error(`QuickBooks push of invoice #${invoice.number} failed:`, err);
    await prisma.invoice.update({ where: { id: invoiceId }, data: { qboSyncError: errorText(err) } });
    return "failed";
  }
}

/**
 * Voids the QuickBooks copy (Void, or Mark as Draft here) and forgets it, so
 * sending again makes a fresh one. Never throws.
 */
export async function voidInvoiceInQuickBooks(invoiceId: string): Promise<void> {
  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  if (!invoice.qboInvoiceId) return;
  const connection = await getConnection();
  if (!connection || invoice.qboRealmId !== connection.realmId) {
    // Not in the connected company: nothing there to void.
    await prisma.invoice.update({ where: { id: invoiceId }, data: { qboInvoiceId: null, qboRealmId: null, qboSyncError: null } });
    return;
  }
  try {
    const current = await readQboInvoice(invoice.qboInvoiceId);
    await qboFetch("/invoice?operation=void", {
      method: "POST",
      body: { Id: invoice.qboInvoiceId, SyncToken: current.SyncToken },
    });
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { qboInvoiceId: null, qboRealmId: null, qboSyncError: null, syncedAt: new Date() },
    });
  } catch (err) {
    console.error(`QuickBooks void of invoice #${invoice.number} failed:`, err);
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { qboSyncError: `Couldn't void it in QuickBooks: ${errorText(err)}` },
    });
  }
}

/** Sent invoices of this customer that aren't in the connected QuickBooks company yet. */
async function waitingInvoiceIds(customerId: string, realmId: string) {
  const invoices = await prisma.invoice.findMany({
    where: { status: { in: ["sent", "paid"] }, customerId },
    select: { id: true, qboInvoiceId: true, qboRealmId: true },
    orderBy: { number: "asc" },
  });
  const copied = await copiedIds("invoice", invoices.map((i) => i.id)); // TESTING
  return invoices.filter((i) => !copied.has(i.id) && (!i.qboInvoiceId || i.qboRealmId !== realmId)).map((i) => i.id);
}

// ---- Customers ----------------------------------------------------------------

export type QboCustomerMatch = { id: string; name: string; email: string | null; address: string | null };

type QboCustomer = {
  Id: string;
  DisplayName: string;
  PrimaryEmailAddr?: { Address?: string };
  BillAddr?: { Line1?: string; City?: string; CountrySubDivisionCode?: string; PostalCode?: string };
};

const matchOf = (c: QboCustomer): QboCustomerMatch => ({
  id: c.Id,
  name: c.DisplayName,
  email: c.PrimaryEmailAddr?.Address ?? null,
  address:
    [c.BillAddr?.Line1, c.BillAddr?.City, c.BillAddr?.CountrySubDivisionCode, c.BillAddr?.PostalCode]
      .filter(Boolean)
      .join(", ") || null,
});

/** QuickBooks customers whose name shares the longest word of `name` (up to 10). */
export async function findQuickBooksCustomers(name: string): Promise<QboCustomerMatch[]> {
  const words = name.split(/[^\p{L}\p{N}&'-]+/u).filter((w) => w.length >= 2);
  const word = words.sort((a, b) => b.length - a.length)[0];
  if (!word) return [];
  const data = await query<{ Customer?: QboCustomer[] }>(
    `SELECT * FROM Customer WHERE DisplayName LIKE '%${quote(word)}%' MAXRESULTS 10`,
  );
  return (data.QueryResponse?.Customer ?? []).map(matchOf);
}

/** Customers waiting on Invoices → QuickBooks review. */
export async function customersToReview() {
  const connection = await getConnection();
  if (!connection) return [];
  const pending = await prisma.customer.findMany({
    where: { invoices: { some: { status: { in: ["sent", "paid"] } } } },
    include: {
      contacts: { where: { isPrimary: true }, take: 1 },
      invoices: { where: { status: { in: ["sent", "paid"] } }, orderBy: { number: "asc" } },
    },
    orderBy: { name: "asc" },
  });
  const copied = await copiedIds("invoice", pending.flatMap((c) => c.invoices.map((i) => i.id))); // TESTING
  return pending
    .filter((c) => !customerLinked(c, connection.realmId))
    .map((c) => ({ ...c, invoices: c.invoices.filter((i) => !copied.has(i.id)) }))
    .filter((c) => c.invoices.length > 0);
}

export async function countCustomersToReview(): Promise<number> {
  if (!(await getSetting("qbo.invoices")).enabled) return 0;
  return (await customersToReview()).length;
}

/**
 * Links a customer to a QuickBooks customer, either one that's already there
 * or a new one created with the reviewed legal name, then sends their
 * waiting invoices. Throws with QuickBooks' reason if it refuses (e.g. the
 * name is taken).
 */
export async function linkCustomer(
  customerId: string,
  choice: { id: string } | { createWithName: string },
): Promise<{ pushed: number; failed: number }> {
  const connection = await getConnection();
  if (!connection) throw new Error("QuickBooks isn't connected.");
  const customer = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    include: { contacts: { where: { isPrimary: true }, take: 1 } },
  });

  let qbo: QboCustomer;
  if ("id" in choice) {
    qbo = (await qboFetch<{ Customer: QboCustomer }>(`/customer/${encodeURIComponent(choice.id)}`)).Customer;
  } else {
    const name = choice.createWithName.trim();
    if (!name) throw new Error("Enter the customer's legal name.");
    const email = customer.email ?? customer.contacts[0]?.email ?? null;
    const phone = customer.phone ?? customer.contacts[0]?.phone ?? null;
    qbo = (
      await qboFetch<{ Customer: QboCustomer }>("/customer", {
        method: "POST",
        body: {
          DisplayName: name.slice(0, QBO_NAME_MAX),
          ...(email ? { PrimaryEmailAddr: { Address: email } } : {}),
          ...(phone ? { PrimaryPhone: { FreeFormNumber: phone } } : {}),
          ...(customer.billingAddress ? { BillAddr: { Line1: customer.billingAddress.slice(0, 500) } } : {}),
        },
      })
    ).Customer;
  }

  await prisma.customer.update({
    where: { id: customerId },
    data: { qboId: qbo.Id, qboRealmId: connection.realmId, qboName: qbo.DisplayName, qboSyncStatus: "synced" },
  });

  let pushed = 0;
  let failed = 0;
  for (const invoiceId of await waitingInvoiceIds(customerId, connection.realmId)) {
    (await pushInvoice(invoiceId)) === "pushed" ? pushed++ : failed++;
  }
  return { pushed, failed };
}
