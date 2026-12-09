import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getConnection, qboConfig } from "@/lib/qbo";
import { QBO_ITEM_TYPES, getItemSyncSummary, getSetting } from "@/lib/settings";
import { listAccounts, type QboAccount } from "@/lib/qbo-items";
import {
  disconnectQuickBooks,
  saveItemImportSettings,
  syncItemsNow,
  testQuickBooks,
} from "../actions";

const MESSAGES: Record<string, { text: string; tone: "success" | "danger" }> = {
  connected: { text: "QuickBooks connected.", tone: "success" },
  tested: { text: "Connection works — QuickBooks answered.", tone: "success" },
  disconnected: {
    text: "QuickBooks disconnected. Your inventory and other synced data were kept.",
    tone: "success",
  },
  saved: { text: "Item settings saved.", tone: "success" },
  synced: { text: "Items synced from QuickBooks.", tone: "success" },
  sync: { text: "The item sync didn't finish — see the details below.", tone: "danger" },
  denied: { text: "Connection cancelled on the QuickBooks screen.", tone: "danger" },
  state: { text: "That sign-in link expired or didn't match. Please try Connect again.", tone: "danger" },
  missing_code: { text: "QuickBooks didn't send back a company. Please try again.", tone: "danger" },
  token: { text: "QuickBooks refused the connection. Check the app keys and redirect URI.", tone: "danger" },
  test: { text: "QuickBooks didn't answer. Try again, or disconnect and reconnect.", tone: "danger" },
  not_configured: { text: "QuickBooks isn't set up on this server yet.", tone: "danger" },
};

// The daily keep-alive stops the connection lapsing from disuse, but Intuit
// also caps a connection's total life (5 years); warn a month before.
const RECONNECT_WARNING_MS = 30 * 24 * 60 * 60 * 1000;

function formatDate(date: Date | string) {
  return new Date(date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default async function QuickBooksSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const config = qboConfig();
  const [connection, importTypes, pushEdits, itemAccounts, lastSync, syncedCount] = await Promise.all([
    getConnection(),
    getSetting("qbo.items.importTypes"),
    getSetting("qbo.items.pushEdits"),
    getSetting("qbo.items.accounts"),
    getItemSyncSummary(),
    prisma.inventoryItem.count({ where: { qboItemId: { not: null } } }),
  ]);
  // The account pickers need QuickBooks' chart of accounts; if it can't be
  // read, the pickers are left out and "automatic" stays in effect.
  let accounts: QboAccount[] | null = null;
  if (connection) {
    try {
      accounts = await listAccounts();
    } catch (err) {
      console.error("Couldn't load QuickBooks accounts:", err);
    }
  }
  const incomeAccounts = accounts?.filter((a) => a.AccountType === "Income") ?? [];
  const expenseAccounts =
    accounts?.filter((a) => ["Cost of Goods Sold", "Expense"].includes(a.AccountType)) ?? [];
  const assetAccounts =
    accounts?.filter((a) => a.AccountType === "Other Current Asset") ?? [];

  const key =
    searchParams.error ??
    (["connected", "tested", "disconnected", "saved", "synced"] as const).find(
      (flag) => searchParams[flag],
    );
  const message = key ? MESSAGES[key] : undefined;

  return (
    <>
      <div className="page-header">
        <h1>QuickBooks Online Integration</h1>
      </div>

      {message && (
        <p className={`notice notice-${message.tone}`} role="status">
          {message.text}
        </p>
      )}

      <div className="card">
        <p className="section-title">Connection</p>
        {!config ? (
          <>
            <p>
              <span className="badge">Not set up</span>
            </p>
            <p className="meta">
              This server doesn&apos;t have its QuickBooks app keys yet, so it can&apos;t connect.
              A developer needs to add the Intuit app&apos;s keys to the hosting environment
              (<code>QBO_CLIENT_ID</code>, <code>QBO_CLIENT_SECRET</code>,{" "}
              <code>QBO_REDIRECT_URI</code> and <code>QBO_ENVIRONMENT</code>). Once they&apos;re
              in, a Connect to QuickBooks button appears here.
            </p>
          </>
        ) : connection ? (
          <>
            <p>
              <span className="badge badge-success">Connected</span>{" "}
              <strong>{connection.companyName ?? "QuickBooks company"}</strong>{" "}
              {connection.environment === "sandbox" && (
                <span className="badge badge-warning">Sandbox</span>
              )}
            </p>
            <p className="meta">
              Company ID {connection.realmId} · connected {formatDate(connection.createdAt)} ·
              stays connected automatically (refreshed daily, last{" "}
              {formatDate(connection.updatedAt)})
            </p>
            {connection.refreshTokenExpiresAt.getTime() - Date.now() < RECONNECT_WARNING_MS && (
              <p className="notice notice-danger" role="status">
                Intuit needs someone to sign in to QuickBooks again by{" "}
                {formatDate(connection.refreshTokenExpiresAt)} to keep the connection.{" "}
                <a href="/api/qbo/connect">Reconnect now</a>
              </p>
            )}
            <div className="button-row">
              <form action={testQuickBooks}>
                <button type="submit" className="btn">
                  Test connection
                </button>
              </form>
              <form action={disconnectQuickBooks}>
                <button type="submit" className="btn btn-secondary">
                  Disconnect
                </button>
              </form>
            </div>
            <p className="meta">Disconnecting keeps all inventory and other synced data.</p>
          </>
        ) : (
          <>
            <p>
              <span className="badge">Not connected</span>{" "}
              {config.environment === "sandbox" && (
                <span className="badge badge-warning">Sandbox</span>
              )}
            </p>
            <p className="meta">
              Connect a QuickBooks Online company so customers, items, stock levels and invoices
              can sync. You&apos;ll sign in to Intuit and choose the company.
            </p>
            {/* Plain link: the connect route redirects off-site to Intuit. */}
            <a href="/api/qbo/connect" className="btn">
              Connect to QuickBooks
            </a>
          </>
        )}
      </div>

      <div className="card">
        <p className="section-title">Products &amp; services</p>
        <p className="meta">
          Imports QuickBooks items into <Link href="/inventory">Inventory</Link> with their
          prices, descriptions and stock on hand. A sync never deletes anything: items removed or made inactive
          in QuickBooks are hidden here, not deleted. Items added by hand aren&apos;t touched.
        </p>

        <form action={saveItemImportSettings} className="stack">
          <div className="field">
            <label>Item types to import</label>
            <div className="checkbox-list">
              {QBO_ITEM_TYPES.map((type) => (
                <label key={type.value} className="field-inline">
                  <input
                    type="checkbox"
                    name="importTypes"
                    value={type.value}
                    defaultChecked={importTypes.includes(type.value)}
                  />
                  {type.label}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label className="field-inline">
              <input type="checkbox" name="pushEdits" defaultChecked={pushEdits} />
              Send item changes back to QuickBooks
            </label>
            <p className="meta">
              New items are created in QuickBooks too, and changes to QuickBooks items here
              (name, SKU, description, cost, price, making inactive) update them there. Turn off
              to keep changes in this app only; the next sync would then put QuickBooks&apos;
              values back.
            </p>
          </div>
          {accounts && (
            <fieldset className="fieldset">
              <legend>Accounts for new items</legend>
              <p className="meta">
                QuickBooks needs these to create an item. &quot;Automatic&quot; copies them from an
                existing QuickBooks item of the same type.
              </p>
              <div className="form-grid">
                {(
                  [
                    ["income", "Income account", incomeAccounts],
                    ["expense", "Expense / cost of goods sold", expenseAccounts],
                    ["asset", "Inventory asset (Inventory items)", assetAccounts],
                  ] as const
                ).map(([field, label, options]) => (
                  <div className="field" key={field}>
                    <label htmlFor={`account-${field}`}>{label}</label>
                    <select
                      id={`account-${field}`}
                      name={`account-${field}`}
                      defaultValue={itemAccounts[field] ?? ""}
                    >
                      <option value="">Automatic</option>
                      {options.map((account) => (
                        <option key={account.Id} value={account.Id}>
                          {account.FullyQualifiedName ?? account.Name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </fieldset>
          )}
          <div>
            <button type="submit" className="btn btn-secondary">
              Save item settings
            </button>
          </div>
        </form>

        <div className="divider-top">
          <p>
            <strong>{syncedCount}</strong> item(s) in inventory came from QuickBooks.
            {lastSync && (
              <>
                {" "}
                Last sync {formatDate(lastSync.at)}
                {lastSync.companyName ? ` from ${lastSync.companyName}` : ""}:{" "}
                {lastSync.ok || lastSync.created + lastSync.updated > 0 ? (
                  <>
                    {lastSync.created} new, {lastSync.updated} updated, {lastSync.deactivated}{" "}
                    hidden.
                  </>
                ) : (
                  <span className="error-text">failed.</span>
                )}
              </>
            )}
          </p>
          {lastSync?.message && (
            <p className={lastSync.ok ? "meta" : "notice notice-danger"}>{lastSync.message}</p>
          )}
          <form action={syncItemsNow}>
            <button type="submit" className="btn" disabled={!connection}>
              Sync items now
            </button>
          </form>
          {!connection && <p className="meta">Connect QuickBooks to sync items.</p>}
        </div>
      </div>
    </>
  );
}
