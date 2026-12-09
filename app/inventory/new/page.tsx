import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { InventoryItemForm } from "@/components/InventoryItemForm";
import { createInventoryItem } from "../actions";

export default async function NewInventoryItemPage() {
  const depots = await prisma.depot.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] });

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>
          <Link href="/inventory" className="back-link" aria-label="Back to Inventory">
            ‹
          </Link>{" "}
          New Item
        </h1>
      </div>
      <p className="meta">
        Items added here stay in this app. To add an item to QuickBooks, create it there and sync.
      </p>
      <InventoryItemForm depots={depots} action={createInventoryItem} submitLabel="Create Item" />
    </main>
  );
}
