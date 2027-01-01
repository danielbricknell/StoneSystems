import Link from "next/link";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getItemSyncSummary, getSetting } from "@/lib/settings";
import { StockBadge } from "@/components/StockBadge";
import { BUNDLE_TYPE, bundleInclude, summarizeBundle } from "@/lib/bundles";
import { ItemRowMenu } from "@/components/ItemRowMenu";
import { setInventoryItemActive } from "./actions";
import { formatDateTime } from "@/lib/time";
import { getConnection } from "@/lib/qbo";
import { getAccess, pageOn } from "@/lib/permissions";
import { isOn } from "@/lib/permission-rules";

// Laid out like Jobber's Pricebook: tabs by item type, a search box, and one
// row per item (name with SKU/description under it) that opens the item.
// Tabs use QuickBooks' item types, since QuickBooks is where items live.
const TABS = [
  { key: "all", label: "All" },
  { key: "Inventory", label: "Inventory" },
  { key: "NonInventory", label: "Non-inventory" },
  { key: "Service", label: "Services" },
  { key: "Group", label: "Bundles" },
] as const;

const TYPE_LABELS: Record<string, string> = {
  Inventory: "Inventory",
  NonInventory: "Non-inventory",
  Service: "Service",
  Group: "Bundle",
};


function money(value: Prisma.Decimal | null) {
  return value
    ? `$${value.toNumber().toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
    : "—";
}

// Same idea as Jobber's Margin column: share of the price left after cost.
function margin(cost: Prisma.Decimal | null, price: Prisma.Decimal | null) {
  if (!price || price.toNumber() <= 0) return "—";
  const pct = ((price.toNumber() - (cost?.toNumber() ?? 0)) / price.toNumber()) * 100;
  return `${Math.round(pct)}%`;
}

// QuickBooks renames inactive items "Name (deleted)"; the Inactive badge
// already says so.
function displayName(name: string) {
  return name.replace(/ \(deleted\)$/, "");
}

function tabHref(type: string, q: string, showInactive: boolean) {
  const params = new URLSearchParams();
  if (type !== "all") params.set("type", type);
  if (q) params.set("q", q);
  if (showInactive) params.set("show", "all");
  const query = params.toString();
  return query ? `/inventory?${query}` : "/inventory";
}

const SAVED_MESSAGES: Record<string, string> = {
  "1": "Item saved.",
  qbo: "Item saved and updated in QuickBooks.",
  created: "Item created.",
  created_qbo: "Item created here and in QuickBooks.",
  deactivated: "Item made inactive. It's hidden from quotes and jobs.",
  reactivated: "Item reactivated.",
};

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const showInactive = searchParams.show === "all";
  const type = TABS.some((t) => t.key === searchParams.type) ? searchParams.type! : "all";
  const q = (searchParams.q ?? "").trim();

  const where: Prisma.InventoryItemWhereInput = {
    ...(showInactive ? {} : { active: true }),
    ...(type !== "all" ? { qboItemType: type } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { sku: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [items, inactiveCount, lowStockThreshold, lastSync, session, connection] =
    await Promise.all([
      prisma.inventoryItem.findMany({ where, orderBy: { name: "asc" }, include: { depot: true, ...bundleInclude } }),
      prisma.inventoryItem.count({ where: { active: false } }),
      getSetting("inventory.lowStockThreshold"),
      getItemSyncSummary(),
      pageOn("inventory"),
      getConnection(),
    ]);
  const access = await getAccess(session.userId);
  const isAdmin = access.admin;
  const canEditItems = isOn(access, "products");
  const canOpenItems = canEditItems || isOn(access, "stock");
  const seesCosts = isOn(access, "jobCosting") || canEditItems;
  const saved = searchParams.saved ? SAVED_MESSAGES[searchParams.saved] : undefined;

  return (
    <main>
      <div className="page-header">
        <h1>Inventory</h1>
        <div className="page-header-actions">
          {isOn(access, "jobCosting") && (
            <Link href="/inventory/stock-report" className="btn btn-secondary">
              Stock Report
            </Link>
          )}
          {canEditItems && (
            <Link href="/inventory/new" className="btn">
              + New Item
            </Link>
          )}
        </div>
      </div>

      {saved && (
        <p className="notice notice-success" role="status">
          {saved}
        </p>
      )}
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          Not changed. {searchParams.error}
        </p>
      )}

      {connection ? (
        <p className="meta">
          Products, services and stock on hand sync both ways with QuickBooks: changes made here
          are sent straight away, and changes made in QuickBooks come in with each sync.{" "}
          {lastSync ? `Last synced ${formatDateTime(lastSync.at)}.` : "Not synced yet."}{" "}
          {isAdmin && <Link href="/settings/quickbooks">Sync settings</Link>}
        </p>
      ) : (
        <p className="meta">
          QuickBooks isn&apos;t connected, so items added or changed here are kept in this app
          only.{" "}
          {isAdmin && <Link href="/settings/quickbooks">Connect QuickBooks</Link>}
        </p>
      )}

      <nav className="tab-bar" aria-label="Item types">
        {TABS.map((tab) => (
          <Link
            key={tab.key}
            href={tabHref(tab.key, q, showInactive)}
            className={`tab-link${tab.key === type ? " tab-link-active" : ""}`}
            aria-current={tab.key === type ? "page" : undefined}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <form className="list-search" action="/inventory">
        {type !== "all" && <input type="hidden" name="type" value={type} />}
        {showInactive && <input type="hidden" name="show" value="all" />}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search by name, SKU or description"
          aria-label="Search items"
        />
      </form>

      {items.length === 0 ? (
        <p className="empty">{q ? `No items match “${q}”.` : "No items here yet."}</p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <th>Name</th>
                {type === "all" && <th>Type</th>}
                {seesCosts && <th className="num">Unit cost</th>}
                {seesCosts && <th className="num">Margin</th>}
                <th className="num">Unit price</th>
                <th>In stock</th>
                <th>Location</th>
                <th>
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                // A bundle's price, cost and stock come from its items.
                const bundle = item.qboItemType === BUNDLE_TYPE ? summarizeBundle(item) : null;
                const unitCost = bundle ? new Prisma.Decimal(bundle.unitCost) : item.unitCost;
                const unitPrice = bundle ? new Prisma.Decimal(bundle.unitPrice) : item.unitPrice;
                const onHand = bundle
                  ? bundle.available
                  : item.quantityOnHand !== null
                    ? item.quantityOnHand.toNumber()
                    : null;
                return (
                  <tr key={item.id} className={item.active ? undefined : "row-inactive"}>
                    <td>
                      {canOpenItems ? (
                        <Link href={`/inventory/${item.id}`} className="row-link">
                          {displayName(item.name)}
                        </Link>
                      ) : (
                        displayName(item.name)
                      )}
                      {!item.active && (
                        <>
                          {" "}
                          <span className="badge">Inactive</span>
                        </>
                      )}
                      {(item.sku || (item.description && item.description !== item.name)) && (
                        <div className="row-sub">
                          {[item.sku, item.description !== item.name ? item.description : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                    </td>
                    {type === "all" && (
                      <td>{item.qboItemType ? TYPE_LABELS[item.qboItemType] ?? item.qboItemType : "—"}</td>
                    )}
                    {seesCosts && <td className="num">{money(unitCost)}</td>}
                    {seesCosts && <td className="num">{margin(unitCost, unitPrice)}</td>}
                    <td className="num">{money(unitPrice)}</td>
                    <td>
                      <StockBadge
                        quantity={onHand}
                        lowStockThreshold={lowStockThreshold}
                        suffix={bundle && onHand !== null ? " can be made" : ""}
                      />
                    </td>
                    <td>{item.depot?.name ?? "—"}</td>
                    <td className="row-menu-cell">
                      {canEditItems && (<ItemRowMenu
                        itemId={item.id}
                        itemName={displayName(item.name)}
                        active={item.active}
                        toggleActive={setInventoryItemActive.bind(null, item.id, !item.active)}
                      />)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {inactiveCount > 0 && (
        <p className="meta">
          {showInactive ? (
            <Link href={tabHref(type, q, false)}>Hide {inactiveCount} inactive item(s)</Link>
          ) : (
            <Link href={tabHref(type, q, true)}>Show {inactiveCount} inactive item(s)</Link>
          )}
        </p>
      )}
    </main>
  );
}
