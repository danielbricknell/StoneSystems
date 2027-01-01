import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { InventoryItemForm } from "@/components/InventoryItemForm";
import { updateInventoryItem } from "../actions";
import { formatDateTime } from "@/lib/time";
import { BUNDLE_TYPE, findBundle, summarizeBundle } from "@/lib/bundles";
import { money, unitMoney } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { StockBadge } from "@/components/StockBadge";
import { PartVendors } from "@/components/PartVendors";
import { getAccess, pageAccess } from "@/lib/permissions";
import { allows, isOn } from "@/lib/permission-rules";

export default async function InventoryItemPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | undefined>;
}) {
  const session = await pageAccess((a) => isOn(a, "products") || isOn(a, "stock"));
  const access = await getAccess(session.userId);
  const [item, depots] = await Promise.all([
    // A malformed id isn't a valid uuid; treat it as not found.
    prisma.inventoryItem.findUnique({ where: { id: params.id } }).catch(() => null),
    prisma.depot.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
  ]);
  if (!item) notFound();

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>
          <Link href="/inventory" className="back-link" aria-label="Back to Inventory">
            ‹
          </Link>{" "}
          {item.name}
        </h1>
      </div>

      {item.qboItemId && (
        <p className="meta">
          From QuickBooks
          {item.qboSyncedAt ? `, last synced ${formatDateTime(item.qboSyncedAt)}` : ""}.
          {item.qboItemType !== BUNDLE_TYPE && " Saving also updates the item in QuickBooks."}
        </p>
      )}
      {!item.active && (
        <p className="meta">
          <span className="badge">Inactive</span> Hidden from quotes and jobs
          {item.qboItemId ? " because it's inactive or removed in QuickBooks" : ""}.
        </p>
      )}

      {item.qboItemType === BUNDLE_TYPE ? (
        <BundleDetails id={item.id} />
      ) : (
        <>
          <InventoryItemForm
            item={item}
            depots={depots}
            action={updateInventoryItem.bind(null, item.id)}
            submitLabel="Save Changes"
            error={searchParams.error}
            canEditItem={isOn(access, "products")}
            canCount={isOn(access, "stock")}
            seesCosts={isOn(access, "products") || isOn(access, "jobCosting")}
          />
          {isOn(access, "products") && <PartVendors itemId={item.id} seesVendors={isOn(access, "vendors")} canAddVendors={isOn(access, "vendors") && allows(access, "customers", "edit")} error={searchParams.vendorError} />}
        </>
      )}
    </main>
  );
}

// A bundle is read-only here: QuickBooks' API can't change bundles, so they're
// edited in QuickBooks and come in with the next sync.
async function BundleDetails({ id }: { id: string }) {
  const [bundle, lowStockThreshold] = await Promise.all([findBundle(id), getSetting("inventory.lowStockThreshold")]);
  if (!bundle) return null;
  const summary = summarizeBundle(bundle);
  return (
    <div className="card stack">
      <p className="section-title">Bundle</p>
      <p className="meta">
        Adding this bundle to a quote, job or invoice adds each item below as its own line, at that item&apos;s
        price. To change what&apos;s in it, edit the bundle in QuickBooks; it updates here with the next sync.
      </p>
      {summary.parts.length === 0 ? (
        <p className="empty">No items in this bundle came across from QuickBooks.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Qty</th>
                <th className="num">Unit price</th>
                <th className="num">Total</th>
                <th>In stock</th>
              </tr>
            </thead>
            <tbody>
              {summary.parts.map((part) => (
                <tr key={part.id}>
                  <td>
                    <Link href={`/inventory/${part.id}`}>{part.name}</Link>
                  </td>
                  <td className="num">{part.quantity}</td>
                  <td className="num">{part.unitPrice === null ? "—" : unitMoney(part.unitPrice)}</td>
                  <td className="num">{money((part.unitPrice ?? 0) * part.quantity)}</td>
                  <td>
                    <StockBadge quantity={part.onHand} lowStockThreshold={lowStockThreshold} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="num">
                  <strong>Bundle price</strong>
                </td>
                <td className="num">
                  <strong>{money(summary.unitPrice)}</strong>
                </td>
                <td>
                  {summary.available !== null && (
                    <span className="meta">{summary.available} can be made from stock</span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
