import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { getItemSyncSummary, getSetting } from "@/lib/settings";
import { StockBadge } from "@/components/StockBadge";

function formatDate(date: string) {
  return new Date(date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const showInactive = searchParams.show === "all";
  const [items, inactiveCount, lowStockThreshold, lastSync, session] = await Promise.all([
    prisma.inventoryItem.findMany({
      where: showInactive ? undefined : { active: true },
      orderBy: { name: "asc" },
      include: { depot: true },
    }),
    prisma.inventoryItem.count({ where: { active: false } }),
    getSetting("inventory.lowStockThreshold"),
    getItemSyncSummary(),
    getSession(),
  ]);
  const isAdmin = !!session && isAdminRole(session.roleName);

  return (
    <main>
      <div className="page-header">
        <h1>Inventory</h1>
        <Link href="/inventory/new" className="btn">
          + New Item
        </Link>
      </div>

      <p className="meta">
        Products and services sync from QuickBooks, which is the source of truth for stock on
        hand.{" "}
        {lastSync ? `Last synced ${formatDate(lastSync.at)}.` : "Not synced yet."}{" "}
        {isAdmin && <Link href="/settings/quickbooks">Sync settings</Link>}
      </p>

      {items.length === 0 ? (
        <p className="empty">No inventory items yet.</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>SKU</th>
                <th>Type</th>
                <th>Unit Cost</th>
                <th>Unit Price</th>
                <th>In Stock</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className={item.active ? undefined : "row-inactive"}>
                  <td>
                    {item.name}{" "}
                    {item.qboItemId && <span className="badge badge-info">QuickBooks</span>}{" "}
                    {!item.active && <span className="badge">Inactive</span>}
                  </td>
                  <td>{item.sku ?? "—"}</td>
                  <td>{item.qboItemType === "NonInventory" ? "Non-inventory" : item.qboItemType ?? "—"}</td>
                  <td>{item.unitCost ? `$${item.unitCost.toFixed(2)}` : "—"}</td>
                  <td>{item.unitPrice ? `$${item.unitPrice.toFixed(2)}` : "—"}</td>
                  <td>
                    <StockBadge
                      quantity={item.quantityOnHand ? item.quantityOnHand.toNumber() : null}
                      lowStockThreshold={lowStockThreshold}
                    />
                  </td>
                  <td>{item.depot?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {inactiveCount > 0 && (
        <p className="meta">
          {showInactive ? (
            <Link href="/inventory">Hide {inactiveCount} inactive item(s)</Link>
          ) : (
            <Link href="/inventory?show=all">Show {inactiveCount} inactive item(s)</Link>
          )}
        </p>
      )}
    </main>
  );
}
