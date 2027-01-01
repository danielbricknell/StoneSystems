import Link from "next/link";
import { reportProblem } from "../actions";
import { pageAdmin } from "@/lib/permissions";

const ERRORS: Record<string, string> = {
  what: "Say in a few words what's wrong.",
  file: "The picture must be a PNG, JPG, WebP, GIF or HEIC file of 4 MB at most.",
};

export default async function ReportProblemPage({ searchParams }: { searchParams: { error?: string } }) {
  await pageAdmin();
  const error = searchParams.error && ERRORS[searchParams.error];
  return (
    <main>
      <h1>Report a problem</h1>
      <p className="meta">For anything the comparison with Jobber doesn&apos;t find by itself.</p>
      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      )}
      <form action={reportProblem} className="card stack">
        <div className="field">
          <label htmlFor="what">What&apos;s wrong?</label>
          <input id="what" name="what" required maxLength={150} />
        </div>
        <div className="field">
          <label htmlFor="details">Details: where, what you did, what you expected</label>
          <textarea id="details" name="details" rows={5} maxLength={4000} />
        </div>
        <div className="field">
          <label htmlFor="file">Screenshot (optional)</label>
          <input id="file" name="file" type="file" accept="image/*" />
        </div>
        <div className="button-row">
          <button type="submit" className="btn">
            Save
          </button>
          <Link href="/testing" className="btn btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </main>
  );
}
