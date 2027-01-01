import Link from "next/link";
import { getSetting } from "@/lib/settings";
import { saveInventorySettings } from "../actions";
import { pageAdmin } from "@/lib/permissions";

export default async function ProductsServicesSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const threshold = await getSetting("inventory.lowStockThreshold");

  return (
    <>
      <div className="page-header">
        <h1>Products &amp; Services</h1>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Products &amp; Services settings saved.
        </p>
      )}
      {searchParams.error === "threshold" && (
        <p className="notice notice-danger" role="status">
          The low-stock level must be a number of 0 or more.
        </p>
      )}

      <div className="card">
        <p className="section-title">Stock levels</p>
        <p className="meta">
          Your products and services are listed on the{" "}
          <Link href="/inventory">Inventory</Link> page. Stock counts come from QuickBooks and are shown on the Inventory page and when adding
          items to a quote or job: <span className="stock stock-ok">green</span> in stock,{" "}
          <span className="stock stock-low">amber</span> at or below the low-stock level,{" "}
          <span className="stock stock-out">red</span> out of stock.
        </p>
        <form action={saveInventorySettings} className="stack">
          <div className="field">
            <label htmlFor="lowStockThreshold">Low-stock level</label>
            <input
              id="lowStockThreshold"
              name="lowStockThreshold"
              type="number"
              min="0"
              step="1"
              required
              defaultValue={threshold}
            />
          </div>
          <div>
            <button type="submit" className="btn">
              Save
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
