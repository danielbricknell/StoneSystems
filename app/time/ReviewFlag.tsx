// Time entries clocked offline that clashed with something (see
// lib/field-sync.ts) carry a reason for the office to check.
export function ReviewFlag({ reason }: { reason: string | null }) {
  if (!reason) return null;
  return (
    <div className="review-flag">
      <span className="badge badge-danger">Needs review</span>
      <span className="meta">{reason}</span>
    </div>
  );
}
