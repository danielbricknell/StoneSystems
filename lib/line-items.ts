import { str } from "./form-data";

/** Reads the line item form; the total is always worked out here. */
export function lineItemData(formData: FormData) {
  const description = str(formData, "description");
  const quantity = Number(str(formData, "quantity") ?? NaN);
  const unitPrice = Number(str(formData, "unitPrice") ?? NaN);
  if (!description || !Number.isFinite(quantity) || !Number.isFinite(unitPrice)) {
    throw new Error("Description, quantity, and unit price are required");
  }
  return { description, quantity, unitPrice, lineTotal: Math.round(quantity * unitPrice * 100) / 100 };
}
