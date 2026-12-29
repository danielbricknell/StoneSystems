import { ConfirmButton } from "@/components/ConfirmButton";
import { param, type SearchParams } from "@/lib/list-params";
import { formatDateTime } from "@/lib/time";
import { jobberConfigured, jobberConnection } from "@/lib/testing/jobber";
import { disconnectFromJobber } from "./actions";

export const dynamic = "force-dynamic";

const MESSAGES: Record<string, { tone: "success" | "danger"; text: string }> = {
  connected: { tone: "success", text: "Connected to Jobber. Stone Systems can read from it, and can't change anything there." },
  disconnected: { tone: "success", text: "Disconnected from Jobber. Everything already copied is still here." },
  not_configured: { tone: "danger", text: "This server doesn't have its Jobber app keys yet." },
  denied: { tone: "danger", text: "Jobber wasn't connected: access wasn't allowed." },
  state: { tone: "danger", text: "That sign-in had expired. Please try Connect to Jobber again." },
  token: { tone: "danger", text: "Jobber didn't accept the connection. Please try again." },
};

// Admins only (middleware.ts). Errors and differences found while Stone
// Systems is tested against Jobber; removed at the switch from Jobber.
export default async function TestingPage({ searchParams }: { searchParams: SearchParams }) {
  const connection = await jobberConnection();
  const message = MESSAGES[param(searchParams, "error") || (["connected", "disconnected"].find((k) => param(searchParams, k)) ?? "")];

  return (
    <main>
      <div className="page-header">
        <h1>Testing</h1>
      </div>
      <p className="meta">Errors and differences found while Stone Systems is tested against Jobber.</p>

      {message && (
        <p className={`notice notice-${message.tone}`} role="status">
          {message.text}
        </p>
      )}

      <div className="card">
        <p className="section-title">Jobber</p>
        {connection ? (
          <>
            <p>
              <span className="badge badge-success">Connected</span> <strong>{connection.accountName ?? "Jobber account"}</strong>
            </p>
            <p className="meta">Read only, since {formatDateTime(connection.since)}. Nothing is ever sent to Jobber.</p>
            <ConfirmButton
              action={disconnectFromJobber}
              label="Disconnect"
              question="Disconnect from Jobber? Everything already copied stays here."
              confirmLabel="Disconnect"
            />
          </>
        ) : (
          <>
            <p className="meta">
              A Jobber admin approves this once. Stone Systems can then read from Jobber, and can&apos;t change anything there.
            </p>
            {jobberConfigured() ? (
              <a href="/api/testing/jobber/connect" className="btn">
                Connect to Jobber
              </a>
            ) : (
              <p className="empty">This server doesn&apos;t have its Jobber app keys yet.</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
