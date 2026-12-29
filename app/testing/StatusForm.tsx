import { STATUSES } from "@/lib/testing/labels";

/** The status and note fields: under the list for several rows, and on a row's own page. */
export function StatusFields({ value, label }: { value?: string; label: string }) {
  return (
    <>
      <div className="field">
        <label htmlFor="status">{label}</label>
        <select id="status" name="status" defaultValue={value ?? "looking"}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="note">Note (needed for Explained)</label>
        <textarea id="note" name="note" rows={2} maxLength={2000} />
      </div>
    </>
  );
}
