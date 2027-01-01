import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { money, unitMoney } from "@/lib/money";
import { StockBadge } from "@/components/StockBadge";
import { STOCK_FILTERS, type StockFilter, stockReport } from "@/lib/stock-report";
import { isOn } from "@/lib/permission-rules";
import { pageAccess } from "@/lib/permissions";

// Inventory → Stock Report (from the 8 Dec meeting; Jobber has no stock
// report). Stock on hand comes from QuickBooks. Values are financial, so the
// report needs job costing as well as the Inventory page.

const FILTER_LABELS: Record<StockFilter, string> = { all: "All", low: "Low stock", out: "Out of stock" };

function reportHref(params: { status?: string; location?: string; q?: string }, path = "/inventory/stock-report") {
  const search = new URLSearchParams();
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.location) search.set("location", params.location);
  if (params.q) search.set("q", params.q);
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

export default async function StockReportPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAccess((a) => isOn(a, "inventory") && isOn(a, "jobCosting"));

  const status: StockFilter = STOCK_FILTERS.includes(searchParams.status as StockFilter)
    ? (searchParams.status as StockFilter)
    : "all";
  const depots = await prisma.depot.findMany({ orderBy: { name: "asc" } });
  const depot = depots.some((d) => d.id === searchParams.location) ? searchParams.location! : "";
  const q = (searchParams.q ?? "").trim();

  const { rows, totals, lowStockThreshold } = await stockReport({ status, depotId: depot || null, q });
  const counts: Record<StockFilter, number | null> = { all: null, low: totals.low, out: totals.out };

  return (
    <main>
      <p className="meta">
        <Link href="/inventory">← Inventory</Link>
      </p>
      <div className="page-header">
        <h1>Stock Report</h1>
        <a href={reportHref({ status, location: depot, q }, "/inventory/stock-report/export")} className="btn btn-secondary">
          Export (CSV)
        </a>
      </div>

      <p className="meta">
        Every active item whose stock is tracked. Stock on hand comes from QuickBooks. Low stock means{" "}
        {lowStockThreshold} or fewer (<Link href="/settings/products-services">change</Link>).
      </p>

      <div className="card">
        <div className="costing">
          {[
            { label: "Items", value: String(totals.items) },
            { label: "Units on hand", value: totals.units.toLocaleString("en-US") },
            { label: "Value at cost", value: money(totals.valueAtCost) },
            { label: "Value at price", value: money(totals.valueAtPrice) },
          ].map((figure) => (
            <p key={figure.label} className="side-figure">
              <strong>{figure.value}</strong>
              <span className="meta">{figure.label}</span>
            </p>
          ))}
        </div>
      </div>

      <nav className="tab-bar" aria-label="Stock level">
        {STOCK_FILTERS.map((key) => (
          <Link
            key={key}
            href={reportHref({ status: key, location: depot, q })}
            className={`tab-link${key === status ? " tab-link-active" : ""}`}
            aria-current={key === status ? "page" : undefined}
          >
            {FILTER_LABELS[key]}
            {counts[key] !== null && ` (${counts[key]})`}
          </Link>
        ))}
      </nav>

      <form className="list-search form-inline" action="/inventory/stock-report">
        {status !== "all" && <input type="hidden" name="status" value={status} />}
        <input type="search" name="q" defaultValue={q} placeholder="Search by name or SKU" aria-label="Search items" />
        {depots.length > 0 && (
          <select name="location" defaultValue={depot} aria-label="Location">
            <option value="">All locations</option>
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
        <button type="submit" className="btn btn-secondary">
          Filter
        </button>
      </form>

      {rows.length === 0 ? (
        <p className="empty">No items match.</p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <th>Name</th>
                <th>Location</th>
                <th>In stock</th>
                <th className="num">Unit cost</th>
                <th className="num">Value at cost</th>
                <th className="num">Unit price</th>
                <th className="num">Value at price</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/inventory/${row.id}`} className="row-link">
                      {row.name}
                    </Link>
                    {row.sku && <div className="row-sub">{row.sku}</div>}
                  </td>
                  <td>{row.depot ?? "—"}</td>
                  <td>
                    <StockBadge quantity={row.onHand} lowStockThreshold={lowStockThreshold} />
                  </td>
                  <td className="num">{row.unitCost === null ? "—" : unitMoney(row.unitCost)}</td>
                  <td className="num">{row.valueAtCost === null ? "—" : money(row.valueAtCost)}</td>
                  <td className="num">{row.unitPrice === null ? "—" : unitMoney(row.unitPrice)}</td>
                  <td className="num">{row.valueAtPrice === null ? "—" : money(row.valueAtPrice)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} className="num">
                  <strong>Total</strong>
                </td>
                <td className="num">
                  <strong>{money(totals.valueAtCost)}</strong>
                </td>
                <td />
                <td className="num">
                  <strong>{money(totals.valueAtPrice)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </main>
  );
}
