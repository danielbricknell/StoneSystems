"use client";

import { useState } from "react";

// Unit cost / unit price inputs with a live margin, like the Costs section of
// Jobber's Pricebook item page.
export function ItemCostFields({
  unitCost,
  unitPrice,
}: {
  unitCost: string;
  unitPrice: string;
}) {
  const [cost, setCost] = useState(unitCost);
  const [price, setPrice] = useState(unitPrice);
  const c = Number(cost) || 0;
  const p = Number(price) || 0;
  const margin = p > 0 ? `${Math.round(((p - c) / p) * 100)}%` : "—";
  const profit = p > 0 ? `$${(p - c).toFixed(2)}` : "—";

  return (
    <div className="form-grid">
      <div className="field">
        <label htmlFor="unitCost">Unit cost</label>
        <input
          id="unitCost"
          name="unitCost"
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          value={cost}
          onChange={(e) => setCost(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="unitPrice">Unit price</label>
        <input
          id="unitPrice"
          name="unitPrice"
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </div>
      <div className="field">
        <span className="field-label">Profit margin</span>
        <p className="field-value" aria-live="polite">
          {margin} <span className="meta">({profit} per unit)</span>
        </p>
      </div>
    </div>
  );
}
