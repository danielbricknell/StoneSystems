"use client";

import { useState } from "react";
import { StockBadge } from "./StockBadge";

type InventoryItem = {
  id: string;
  name: string;
  unitPrice: number | null;
  unitCost?: number | null; // left out for people who may not see costs
  quantityOnHand: number | null;
};

export function LineItemForm({
  action,
  inventoryItems,
  lowStockThreshold,
  showCost = false,
}: {
  action: (formData: FormData) => void;
  inventoryItems: InventoryItem[];
  lowStockThreshold: number;
  showCost?: boolean;
}) {
  const [inventoryItemId, setInventoryItemId] = useState("");
  const [description, setDescription] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const selectedItem = inventoryItems.find((i) => i.id === inventoryItemId);

  function handleInventorySelect(id: string) {
    setInventoryItemId(id);
    const item = inventoryItems.find((i) => i.id === id);
    if (item) {
      setDescription(item.name);
      setUnitPrice(item.unitPrice !== null ? String(item.unitPrice) : "");
      setUnitCost(item.unitCost != null ? String(item.unitCost) : "");
    }
  }

  return (
    <form action={action} className="form-inline">
      {inventoryItems.length > 0 && (
        <div className="field">
          <label htmlFor="inventoryItemId">From catalog</label>
          <select
            id="inventoryItemId"
            name="inventoryItemId"
            value={inventoryItemId}
            onChange={(event) => handleInventorySelect(event.target.value)}
          >
            <option value="">Custom line item</option>
            {inventoryItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.quantityOnHand !== null ? ` (${item.quantityOnHand} in stock)` : ""}
              </option>
            ))}
          </select>
          {selectedItem && selectedItem.quantityOnHand !== null && (
            <span className="stock-hint">
              <StockBadge
                quantity={selectedItem.quantityOnHand}
                lowStockThreshold={lowStockThreshold}
                suffix=" in stock"
              />
            </span>
          )}
        </div>
      )}
      <div className="field">
        <label htmlFor="description">Description</label>
        <input
          id="description"
          name="description"
          required
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="quantity">Qty</label>
        <input id="quantity" name="quantity" type="number" step="0.01" defaultValue="1" required />
      </div>
      <div className="field">
        <label htmlFor="unitPrice">Unit price</label>
        <input
          id="unitPrice"
          name="unitPrice"
          type="number"
          step="0.01"
          required
          value={unitPrice}
          onChange={(event) => setUnitPrice(event.target.value)}
        />
      </div>
      {showCost && (
        <div className="field">
          <label htmlFor="unitCost">Unit cost</label>
          <input
            id="unitCost"
            name="unitCost"
            type="number"
            step="0.01"
            min="0"
            placeholder="Not shown to the customer"
            value={unitCost}
            onChange={(event) => setUnitCost(event.target.value)}
          />
        </div>
      )}
      <label className="field-inline">
        <input type="checkbox" name="taxable" defaultChecked /> Taxable
      </label>
      <button type="submit" className="btn btn-secondary">
        + Add Line Item
      </button>
    </form>
  );
}
