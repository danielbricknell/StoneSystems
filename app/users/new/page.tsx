import Link from "next/link";
import { PRESETS } from "@/lib/permission-rules";
import { prisma } from "@/lib/prisma";
import { createUser } from "../actions";
import { UserFields } from "../UserFields";
import { USER_ERRORS } from "../errors";
import { pageAdmin } from "@/lib/permissions";

export default async function NewUserPage({ searchParams }: { searchParams: { error?: string } }) {
  await pageAdmin();
  const depots = await prisma.depot.findMany({ where: { type: "office" }, orderBy: { name: "asc" } });

  return (
    <div>
      <div className="page-header">
        <h1>New Team Member</h1>
        <Link href="/users">Cancel</Link>
      </div>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          {USER_ERRORS[searchParams.error] ?? "Not saved."}
        </p>
      )}
      <form action={createUser} className="card stack">
        <UserFields depots={depots} access={{ admin: false, permissions: PRESETS.fieldCrew }} />
        <div>
          <button type="submit" className="btn">
            Create Team Member
          </button>
        </div>
      </form>
    </div>
  );
}
