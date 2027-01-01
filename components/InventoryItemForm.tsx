import Link from "next/link";
import type { Depot, InventoryItem } from "@prisma/client";
import { QBO_ITEM_TYPES } from "@/lib/settings";
import { ItemCostFields } from "./ItemCostFields";

// The item page, laid out like Jobber's Pricebook item: a Details card, a
// Costs card, then stock, with Cancel / Save at the bottom. Used for both new
// and existing items. For an item from QuickBooks, its type is QuickBooks'
// to change; its stock can be changed here and is sent to QuickBooks.
export function InventoryItemForm({
  item,
  depots,
  action,
  submitLabel,
  error,
  canEditItem,
  canCount,
  seesCosts,
}: {
  item?: InventoryItem;
  depots: Depot[];
  action: (formData: FormData) => void | Promise<void>;
  submitLabel: string;
  // Shown beside the Save button (always on screen) when a save failed.
  error?: string;
  canEditItem: boolean;
  canCount: boolean;
  seesCosts: boolean;
}) {
  const fromQuickBooks = !!item?.qboItemId;
  const typeLabel =
    QBO_ITEM_TYPES.find((t) => t.value === item?.qboItemType)?.label ?? item?.qboItemType ?? "—";

  return (
    <form action={action}>
      <fieldset className="plain-fieldset" disabled={!canEditItem}>
      <div className="card stack">
        <p className="section-title">Details</p>
        <div className="field">
          <label htmlFor="itemType">Item type</label>
          {fromQuickBooks ? (
            <>
              <input id="itemType" value={typeLabel} readOnly disabled />
              <p className="meta">The type is set in QuickBooks; change it there and sync.</p>
            </>
          ) : (
            <select id="itemType" name="itemType" defaultValue={item?.qboItemType ?? "Inventory"}>
              {/* Bundles can only be made in QuickBooks (its API can't create them). */}
              {QBO_ITEM_TYPES.filter((type) => type.value !== "Group").map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="field">
          <label htmlFor="name">Name *</label>
          <input id="name" name="name" required maxLength={100} defaultValue={item?.name ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="sku">SKU</label>
          <input id="sku" name="sku" maxLength={100} defaultValue={item?.sku ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={4000}
            defaultValue={item?.description ?? ""}
          />
        </div>
      </div>

      {seesCosts && (
        <div className="card stack">
          <p className="section-title">Costs</p>
          <ItemCostFields
            unitCost={item?.unitCost?.toString() ?? ""}
            unitPrice={item?.unitPrice?.toString() ?? ""}
          />
        </div>
      )}
      </fieldset>

      <div className="card stack">
        <p className="section-title">Stock</p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="quantityOnHand">Quantity on hand</label>
            {fromQuickBooks && item?.qboItemType !== "Inventory" ? (
              <>
                <input id="quantityOnHand" value="Not tracked" readOnly disabled />
                <p className="meta">QuickBooks only tracks stock for Inventory items.</p>
              </>
            ) : (
              <input
                id="quantityOnHand"
                name="quantityOnHand"
                type="number"
                step="1"
                min="0"
                disabled={!canCount}
                defaultValue={item?.quantityOnHand?.toString() ?? ""}
              />
            )}
          </div>
          <div className="field">
            <label htmlFor="depotId">Location</label>
            <select id="depotId" name="depotId" disabled={!canEditItem} defaultValue={item?.depotId ?? ""}>
              <option value="">Unassigned</option>
              {depots.map((depot) => (
                <option key={depot.id} value={depot.id}>
                  {depot.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="form-footer">
        {error && (
          <p className="form-footer-error" role="alert">
            {error}
          </p>
        )}
        <Link href="/inventory" className="btn btn-secondary">
          Cancel
        </Link>
        <button type="submit" className="btn">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
