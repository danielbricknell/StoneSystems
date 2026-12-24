import { withGeneral } from "@/lib/time-work";

// "Job or category" when logging time: General and the business's categories
// (driving, supplies, ...) first, then the jobs.
export function WorkSelect({
  jobs,
  categories,
  defaultValue = "",
  label = "Job or category",
}: {
  jobs: { id: string; number: number; title: string; customer: { name: string } }[];
  categories: string[];
  defaultValue?: string;
  label?: string;
}) {
  return (
    <div className="field">
      <label htmlFor="work">{label}</label>
      <select id="work" name="work" required defaultValue={defaultValue}>
        <option value="">Select a job or category</option>
        <optgroup label="Not for a job">
          {withGeneral(categories).map((category) => (
            <option key={category} value={`category:${category}`}>
              {category}
            </option>
          ))}
        </optgroup>
        <optgroup label="Jobs">
          {jobs.map((job) => (
            <option key={job.id} value={`job:${job.id}`}>
              {job.customer.name} – #{job.number} {job.title}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}
