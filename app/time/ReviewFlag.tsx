// Time entries that clashed with something (see lib/field-sync.ts) carry a
// reason for the office to check. Approving the entry settles it; the reason
// stays as a record.
export function ReviewFlag({ reason, settled = false }: { reason: string | null; settled?: boolean }) {
  if (!reason) return null;
  return (
    <div className="review-flag">
      {!settled && <span className="badge badge-danger">Needs review</span>}
      <span className="meta">
        {settled && "Checked: "}
        {reason}
      </span>
    </div>
  );
}
