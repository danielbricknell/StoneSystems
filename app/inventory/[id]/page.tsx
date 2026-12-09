import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { InventoryItemForm } from "@/components/InventoryItemForm";
import { updateInventoryItem } from "../actions";

function formatDate(date: Date) {
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default async function InventoryItemPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: Record<string, string | undefined>;
}) {
  const [item, depots, pushEdits] = await Promise.all([
    // A malformed id isn't a valid uuid; treat it as not found.
    prisma.inventoryItem.findUnique({ where: { id: params.id } }).catch(() => null),
    prisma.depot.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
    getSetting("qbo.items.pushEdits"),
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
          {item.qboSyncedAt ? `, last synced ${formatDate(item.qboSyncedAt)}` : ""}.{" "}
          {pushEdits
            ? "Saving also updates the item in QuickBooks."
            : "Edits stay in this app only; the next sync puts QuickBooks' values back."}
        </p>
      )}
      {!item.active && (
        <p className="meta">
          <span className="badge">Inactive</span> Hidden from quotes and jobs
          {item.qboItemId ? " because it's inactive or removed in QuickBooks" : ""}.
        </p>
      )}

      <InventoryItemForm
        item={item}
        depots={depots}
        action={updateInventoryItem.bind(null, item.id)}
        submitLabel="Save Changes"
        error={searchParams.error}
      />
    </main>
  );
}
