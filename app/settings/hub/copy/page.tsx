import Link from "next/link";
import { pageAdmin } from "@/lib/permissions";
import { CopyForm } from "./CopyForm";

// Settings → Employee Hub → Copy the old hub. For the switch-over only.
export default async function CopyOldHubPage() {
  await pageAdmin();
  return (
    <>
      <div className="page-header">
        <h1>
          <Link href="/settings/hub" className="back-link" aria-label="Back to Employee Hub settings">
            ‹
          </Link>{" "}
          Copy the old hub
        </h1>
      </div>
      <p>
        Brings over everything from the old Employee Hub on Claude. Choose the file, check who and what goes where, then
        copy. Nothing already in Stone Systems is changed or deleted, and copying again doesn&apos;t add anything twice.
      </p>
      <CopyForm />
    </>
  );
}
