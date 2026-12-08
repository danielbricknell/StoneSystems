import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { getConnection, qboConfig } from "@/lib/qbo";
import { disconnectQuickBooks, testQuickBooks } from "./actions";

const MESSAGES: Record<string, { text: string; tone: "success" | "danger" }> = {
  connected: { text: "QuickBooks connected.", tone: "success" },
  tested: { text: "Connection works — QuickBooks answered.", tone: "success" },
  disconnected: { text: "QuickBooks disconnected.", tone: "success" },
  denied: { text: "Connection cancelled on the QuickBooks screen.", tone: "danger" },
  state: { text: "That sign-in link expired or didn't match. Please try Connect again.", tone: "danger" },
  missing_code: { text: "QuickBooks didn't send back a company. Please try again.", tone: "danger" },
  token: { text: "QuickBooks refused the connection. Check the app keys and redirect URI.", tone: "danger" },
  test: { text: "QuickBooks didn't answer. Try again, or disconnect and reconnect.", tone: "danger" },
  not_configured: { text: "QuickBooks keys aren't set up on the server yet.", tone: "danger" },
};

function formatDate(date: Date) {
  return date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default async function QuickBooksPage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  const session = await requireSession();
  if (!isAdminRole(session.roleName)) redirect("/");

  const config = qboConfig();
  const connection = await getConnection();
  const key =
    searchParams.error ??
    (searchParams.connected && "connected") ??
    (searchParams.tested && "tested") ??
    (searchParams.disconnected && "disconnected");
  const message = key ? MESSAGES[key] : undefined;

  return (
    <main>
      <div className="page-header">
        <h1>QuickBooks</h1>
      </div>

      {message && (
        <p className={`notice notice-${message.tone}`} role="status">
          {message.text}
        </p>
      )}

      <div className="card">
        <p className="section-title">Connection</p>
        {!config ? (
          <p className="meta">
            Not configured. Set <code>QBO_CLIENT_ID</code>, <code>QBO_CLIENT_SECRET</code> and{" "}
            <code>QBO_REDIRECT_URI</code> in the environment.
          </p>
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
              sign-in valid until {formatDate(connection.refreshTokenExpiresAt)}
            </p>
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
    </main>
  );
}
