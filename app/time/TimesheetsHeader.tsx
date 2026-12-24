import Link from "next/link";
import { waitingForApproval } from "@/lib/time-approval";

// "Timesheets" heading with Jobber's tabs. Only people who approve time see
// the Approve time tab, with how many people are waiting; admins also get the gear for the Timesheets settings.
export async function TimesheetsHeader({
  active,
  canApprove,
  isAdmin,
}: {
  active: "timesheets" | "by-person";
  canApprove: boolean;
  isAdmin: boolean;
}) {
  const waiting = canApprove ? (await waitingForApproval()).people : 0;
  return (
    <>
      <div className="page-header">
        <h1>Timesheets</h1>
        {isAdmin && (
          <Link href="/settings/timesheets" className="icon-btn" aria-label="Timesheets settings" title="Timesheets settings">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </Link>
        )}
      </div>
      {canApprove && (
        <nav className="tab-bar" aria-label="Timesheets">
          <Link href="/time" className={`tab-link${active === "timesheets" ? " tab-link-active" : ""}`}>
            Timesheets
          </Link>
          <Link href="/time/by-person" className={`tab-link${active === "by-person" ? " tab-link-active" : ""}`}>
            Approve time{" "}
            {waiting > 0 && (
              <span className="tab-count">
                {waiting}
                <span className="visually-hidden"> {waiting === 1 ? "person" : "people"} waiting</span>
              </span>
            )}
          </Link>
        </nav>
      )}
    </>
  );
}
