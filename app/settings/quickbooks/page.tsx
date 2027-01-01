import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getConnection, qboConfig } from "@/lib/qbo";
import { QBO_ITEM_TYPES, getItemSyncSummary, getSetting } from "@/lib/settings";
import { listAccounts, type QboAccount } from "@/lib/qbo-items";
import { invoiceSettingChoices, type QboChoice } from "@/lib/qbo-invoices";
import { getPaymentSyncSummary } from "@/lib/qbo-payments";
import {
  disconnectQuickBooks,
  saveInvoicePushSettings,
  syncPaymentsNow,
  saveItemImportSettings,
  syncItemsNow,
  testQuickBooks,
} from "../actions";
import { formatDateTime } from "@/lib/time";
import { pageAdmin } from "@/lib/permissions";

const MESSAGES: Record<string, { text: string; tone: "success" | "danger" }> = {
  connected: { text: "QuickBooks connected.", tone: "success" },
  tested: { text: "Connection works — QuickBooks answered.", tone: "success" },
  disconnected: {
    text: "QuickBooks disconnected. Your inventory and other synced data were kept.",
    tone: "success",
  },
  saved: { text: "Item settings saved.", tone: "success" },
  invoicesSaved: { text: "Invoice settings saved.", tone: "success" },
  paymentsSynced: { text: "Payments synced from QuickBooks.", tone: "success" },
  payments: { text: "The payment sync didn't finish — see the details below.", tone: "danger" },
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


export default async function QuickBooksSettingsPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const config = qboConfig();
  const [connection, importTypes, itemAccounts, lastSync, syncedCount, invoiceSettings, paymentSync] = await Promise.all([
    getConnection(),
    getSetting("qbo.items.importTypes"),
    getSetting("qbo.items.accounts"),
    getItemSyncSummary(),
    prisma.inventoryItem.count({ where: { qboItemId: { not: null } } }),
    getSetting("qbo.invoices"),
    getPaymentSyncSummary(),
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
  let invoiceChoices: { items: QboChoice[]; taxCodes: QboChoice[] } | null = null;
  if (connection) {
    try {
      invoiceChoices = await invoiceSettingChoices();
    } catch (err) {
      console.error("Couldn't load QuickBooks items and tax codes:", err);
    }
  }
  const incomeAccounts = accounts?.filter((a) => a.AccountType === "Income") ?? [];
  const expenseAccounts =
    accounts?.filter((a) => ["Cost of Goods Sold", "Expense"].includes(a.AccountType)) ?? [];
  const assetAccounts =
    accounts?.filter((a) => a.AccountType === "Other Current Asset") ?? [];

  const key =
    searchParams.error ??
    (["connected", "tested", "disconnected", "saved", "invoicesSaved", "paymentsSynced", "synced"] as const).find(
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
              Company ID {connection.realmId} · connected {formatDateTime(connection.createdAt)} ·
              stays connected automatically (refreshed daily, last{" "}
              {formatDateTime(connection.updatedAt)})
            </p>
            {connection.refreshTokenExpiresAt.getTime() - Date.now() < RECONNECT_WARNING_MS && (
              <p className="notice notice-danger" role="status">
                Intuit needs someone to sign in to QuickBooks again by{" "}
                {formatDateTime(connection.refreshTokenExpiresAt)} to keep the connection.{" "}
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
          <p className="meta">
            Items are kept in step both ways: new items, edits (name, SKU, description, cost,
            price, stock on hand) and making items inactive here are sent to QuickBooks, and
            changes made in QuickBooks come in with each sync (daily, or Sync items now).
          </p>
          {accounts && (
            <fieldset className="fieldset">
              <legend>QuickBooks accounts</legend>
              <p className="meta">
                QuickBooks needs the first three to create an item; &quot;Automatic&quot; copies them
                from an existing QuickBooks item of the same type. A stock change made here is
                recorded in QuickBooks as an inventory quantity adjustment, posted to the last
                account (&quot;Automatic&quot; uses Inventory Shrinkage, as QuickBooks does).
              </p>
              <div className="form-grid">
                {(
                  [
                    ["income", "Income account", incomeAccounts],
                    ["expense", "Expense / cost of goods sold", expenseAccounts],
                    ["asset", "Inventory asset (Inventory items)", assetAccounts],
                    ["adjustment", "Stock changes made in this app", expenseAccounts],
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
                Last sync {formatDateTime(lastSync.at)}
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

      <div className="card" id="invoices">
        <p className="section-title">Invoices</p>
        <p className="meta">
          Marking an invoice as sent creates it in QuickBooks with the same invoice number, lines, discount and tax,
          ready to send from QuickBooks with its payment link. Later edits update it there; voiding or moving it back
          to draft voids it there. Customers are only created in QuickBooks after someone checks their legal name on{" "}
          <Link href="/invoices/quickbooks-review">Invoices → QuickBooks review</Link>.
        </p>
        <form action={saveInvoicePushSettings} className="stack">
          <label className="field-inline">
            <input type="checkbox" name="enabled" defaultChecked={invoiceSettings.enabled} />
            Send invoices to QuickBooks
          </label>
          {invoiceChoices && (
            <div className="form-grid">
              <div className="field">
                <label htmlFor="qbo-invoice-item">Item for lines not from QuickBooks</label>
                <select id="qbo-invoice-item" name="itemId" defaultValue={invoiceSettings.itemId ?? ""}>
                  <option value="">Automatic (&quot;Services&quot;)</option>
                  {invoiceChoices.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <p className="meta">Used for lines typed in by hand.</p>
              </div>
              <div className="field">
                <label htmlFor="qbo-invoice-tax">Sales tax code</label>
                <select id="qbo-invoice-tax" name="taxCodeId" defaultValue={invoiceSettings.taxCodeId ?? ""}>
                  <option value="">Automatic (QuickBooks&apos; default)</option>
                  {invoiceChoices.taxCodes.map((code) => (
                    <option key={code.id} value={code.id}>
                      {code.name}
                    </option>
                  ))}
                </select>
                <p className="meta">The tax amount is always this app&apos;s, so both totals match.</p>
              </div>
            </div>
          )}
          <div>
            <button type="submit" className="btn btn-secondary">
              Save invoice settings
            </button>
          </div>
        </form>

        <div className="divider-top">
          <p className="meta">
            Payments go both ways: a payment recorded here is created in QuickBooks, and payments made or recorded
            in QuickBooks come in within seconds, with a daily check as a backup. Invoices from before this app
            (not in QuickBooks through it) are left alone.
          </p>
          <p>
            {paymentSync ? (
              <>
                Last payment sync {formatDateTime(paymentSync.at)}:{" "}
                {paymentSync.ok ? (
                  <>
                    {paymentSync.added} new, {paymentSync.updated} changed, {paymentSync.removed} removed.
                  </>
                ) : (
                  <span className="error-text">failed.</span>
                )}
              </>
            ) : (
              "Payments haven't been synced yet."
            )}
          </p>
          {paymentSync?.message && <p className="notice notice-danger">{paymentSync.message}</p>}
          <form action={syncPaymentsNow}>
            <button type="submit" className="btn" disabled={!connection}>
              Sync payments now
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
