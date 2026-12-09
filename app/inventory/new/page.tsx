import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getConnection } from "@/lib/qbo";
import { getSetting } from "@/lib/settings";
import { InventoryItemForm } from "@/components/InventoryItemForm";
import { createInventoryItem } from "../actions";

// New item, or a copy of one (row menu → Duplicate, ?from=<id>), like Jobber.
export default async function NewInventoryItemPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const [depots, source, pushEdits, connection] = await Promise.all([
    prisma.depot.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
    searchParams.from
      ? prisma.inventoryItem.findUnique({ where: { id: searchParams.from } }).catch(() => null)
      : null,
    getSetting("qbo.items.pushEdits"),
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
  const toQuickBooks = pushEdits && !!connection;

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
          : "Items added here stay in this app only."}
      </p>
      <InventoryItemForm
        item={copy}
        depots={depots}
        action={createInventoryItem}
        submitLabel={copy ? "Create Copy" : "Create Item"}
        error={searchParams.error}
      />
    </main>
  );
}
