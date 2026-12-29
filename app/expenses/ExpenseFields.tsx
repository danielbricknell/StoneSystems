import { businessDateString } from "@/lib/time";
import { ReceiptInput } from "./ReceiptInput";

type Values = {
  name: string;
  description: string | null;
  spentOn: string;
  amount: number | null;
  jobId: string | null;
  vendorId: string | null;
  reimburseToId: string | null;
  receiptUrl: string | null;
};

export function ExpenseFields({
  jobs,
  people,
  vendors,
  values,
}: {
  jobs: { id: string; number: number; title: string; customer: { name: string } }[];
  people: { id: string; fullName: string }[];
  vendors: { id: string; name: string }[];
  values: Values;
}) {
  return (
    <div className="card stack">
      <div className="form-grid">
        <div className="field">
          <label htmlFor="name">Item *</label>
          <input
            id="name"
            name="name"
            required
            maxLength={200}
            placeholder="e.g. Home Depot, cable and anchors"
            defaultValue={values.name}
          />
        </div>
        <div className="field">
          <label htmlFor="amount">Total *</label>
          <input
            id="amount"
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            defaultValue={values.amount ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor="spentOn">Date *</label>
          <input
            id="spentOn"
            name="spentOn"
            type="date"
            required
            max={businessDateString()}
            defaultValue={values.spentOn}
          />
        </div>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="vendorId">Vendor</label>
          <select id="vendorId" name="vendorId" defaultValue={values.vendorId ?? ""}>
            <option value="">None, or not listed</option>
            {vendors.map((vendor) => (
              <option key={vendor.id} value={vendor.id}>
                {vendor.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="jobId">Job</label>
          <select id="jobId" name="jobId" defaultValue={values.jobId ?? ""}>
            <option value="">Not for a job</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.customer.name} – #{job.number} {job.title}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="reimburseToId">Reimburse to</label>
          <select id="reimburseToId" name="reimburseToId" defaultValue={values.reimburseToId ?? ""}>
            <option value="">No one (paid by the company)</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="description">Description</label>
        <textarea id="description" name="description" rows={2} defaultValue={values.description ?? ""} />
      </div>
      {values.receiptUrl && (
        <div className="field">
          <span className="field-label">Receipt</span>
          <a href={values.receiptUrl} target="_blank" rel="noreferrer" className="receipt-link">
            {values.receiptUrl.endsWith(".pdf") ? (
              "Open the PDF"
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- private file, served by the app
              <img src={values.receiptUrl} alt="Receipt" className="attachment-thumb" />
            )}
          </a>
          <label className="field-inline">
            <input type="checkbox" name="removeReceipt" /> Remove this receipt
          </label>
        </div>
      )}
      <ReceiptInput label={values.receiptUrl ? "Replace the receipt" : "Receipt"} />
    </div>
  );
}
