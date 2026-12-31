"use client";

import { useState } from "react";
import { money, unitMoney } from "@/lib/money";
import { formatCalendarDate } from "@/lib/time";
import { ConfirmButton } from "./ConfirmButton";
import { OptionalFields } from "./OptionalFields";

export type LineItemRow = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  taxable: boolean;
  unitCost?: number | null; // left out for people who may not see costs
  serviceDate?: string | null; // on an invoice for visits
  option?: { optional: boolean; selected: boolean }; // on quotes
  update: (formData: FormData) => Promise<void>;
  remove: () => Promise<void>;
};

// Line items on a quote or job. As in Jobber they can be changed or removed
// after they're added. The unit cost only shows while editing, so it's never
// on a printed quote or invoice.
export function LineItemsTable({
  items,
  canEdit,
  showMoney = true,
  quantityStep = "0.01",
  footer,
}: {
  items: LineItemRow[];
  canEdit: boolean;
  showMoney?: boolean;
  quantityStep?: string; // finer on invoices, which can bill part of a job
  footer?: { label: string; value: string; strong?: boolean }[];
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const columns = 2 + (showMoney ? 2 : 0) + (canEdit ? 1 : 0);

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Line item</th>
            <th className="num">Quantity</th>
            {showMoney && (
              <>
                <th className="num">Unit price</th>
                <th className="num">Total</th>
              </>
            )}
            {canEdit && (
              <th className="no-print">
                <span className="visually-hidden">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((item) =>
            editing === item.id ? (
              <tr key={item.id}>
                <td colSpan={columns}>
                  <form
                    className="line-item-edit"
                    action={async (formData) => {
                      await item.update(formData);
                      setEditing(null);
                    }}
                  >
                    <div className="field line-item-description">
                      <label htmlFor={`d-${item.id}`}>Description</label>
                      <textarea id={`d-${item.id}`} name="description" rows={2} required defaultValue={item.description} />
                    </div>
                    <div className="field">
                      <label htmlFor={`q-${item.id}`}>Quantity</label>
                      <input id={`q-${item.id}`} name="quantity" type="number" step={quantityStep} required defaultValue={item.quantity} />
                    </div>
                    <div className="field">
                      <label htmlFor={`p-${item.id}`}>Unit price</label>
                      <input id={`p-${item.id}`} name="unitPrice" type="number" step="any" required defaultValue={item.unitPrice} />
                    </div>
                    {item.unitCost !== undefined && (
                      <div className="field">
                        <label htmlFor={`c-${item.id}`}>Unit cost</label>
                        <input
                          id={`c-${item.id}`}
                          name="unitCost"
                          type="number"
                          step="any"
                          min="0"
                          defaultValue={item.unitCost ?? ""}
                        />
                      </div>
                    )}
                    <label className="field-inline">
                      <input type="checkbox" name="taxable" defaultChecked={item.taxable} /> Taxable
                    </label>
                    {item.option && <OptionalFields {...item.option} />}
                    <div className="button-row">
                      <button type="submit" className="btn">
                        Save
                      </button>
                      <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </td>
              </tr>
            ) : (
              <tr key={item.id} className={item.option && !item.option.selected ? "line-left-out" : undefined}>
                <td className="cell-text pre-line">
                  {item.description}
                  {item.serviceDate && <div className="row-sub">Service date: {formatCalendarDate(item.serviceDate, { dateStyle: "medium" })}</div>}
                  {item.option?.optional && (
                    <div className="row-sub">{item.option.selected ? "Optional" : "Not included"}</div>
                  )}
                  {showMoney && !item.taxable && <div className="row-sub">Not taxed</div>}
                </td>
                <td className="num">{item.quantity}</td>
                {showMoney && (
                  <>
                    <td className="num">{unitMoney(item.unitPrice)}</td>
                    <td className="num">{money(item.lineTotal)}</td>
                  </>
                )}
                {canEdit && (
                  <td className="row-actions no-print">
                    <button
                      type="button"
                      className="btn-text"
                      aria-label={`Edit ${item.description}`}
                      onClick={() => setEditing(item.id)}
                    >
                      Edit
                    </button>
                    <ConfirmButton action={item.remove} label="Delete" question="Delete this line item?" />
                  </td>
                )}
              </tr>
            ),
          )}
        </tbody>
        {showMoney && footer && (
          <tfoot>
            {footer.map((line) => (
              <tr key={line.label}>
                <td colSpan={3} className="num">
                  {line.strong ? <strong>{line.label}</strong> : line.label}
                </td>
                <td className="num">{line.strong ? <strong>{line.value}</strong> : line.value}</td>
                {canEdit && <td className="no-print" />}
              </tr>
            ))}
          </tfoot>
        )}
      </table>
    </div>
  );
}
