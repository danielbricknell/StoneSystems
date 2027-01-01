import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getConnection } from "@/lib/qbo";
import { InventoryItemForm } from "@/components/InventoryItemForm";
import { createInventoryItem } from "../actions";
import { getAccess, pageOn } from "@/lib/permissions";
import { isOn } from "@/lib/permission-rules";

// New item, or a copy of one (row menu → Duplicate, ?from=<id>), like Jobber.
export default async function NewInventoryItemPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const session = await pageOn("products");
  const access = await getAccess(session.userId);
  const [depots, source, connection] = await Promise.all([
    prisma.depot.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
    searchParams.from
      ? prisma.inventoryItem.findUnique({ where: { id: searchParams.from } }).catch(() => null)
      : null,
    getConnection(),
  ]);

  // The copy starts as a new, unlinked item; QuickBooks needs a unique name.
  const copy = source
    ? {
        ...source,
        id: "",
        name: `${source.name.replace(/ \(deleted\)$/, "")} (copy)`.slice(0, 100),
        qboItemId: null,
        qboRealmId: null,
        qboSyncStatus: null,
        qboSyncedAt: null,
        quantityOnHand: null,
        active: true,
      }
    : undefined;
  const toQuickBooks = !!connection;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>
          <Link href="/inventory" className="back-link" aria-label="Back to Inventory">
            ‹
          </Link>{" "}
          {copy ? "Duplicate Item" : "New Item"}
        </h1>
      </div>
      <p className="meta">
        {toQuickBooks
          ? `The item is also created in QuickBooks (${connection.companyName ?? "the connected company"}).`
          : "QuickBooks isn't connected, so the item is kept in this app only."}
      </p>
      <InventoryItemForm
        item={copy}
        depots={depots}
        action={createInventoryItem}
        submitLabel={copy ? "Create Copy" : "Create Item"}
        error={searchParams.error}
        canEditItem
        canCount={isOn(access, "stock")}
        seesCosts
      />
    </main>
  );
}
