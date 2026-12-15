import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { createUser } from "../actions";
import { UserFields } from "../UserFields";
import { USER_ERRORS } from "../errors";

export default async function NewUserPage({ searchParams }: { searchParams: { error?: string } }) {
  const [roles, depots] = await Promise.all([
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.depot.findMany({ where: { type: "office" }, orderBy: { name: "asc" } }),
  ]);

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
        <UserFields roles={roles} depots={depots} />
        <div>
          <button type="submit" className="btn">
            Create Team Member
          </button>
        </div>
      </form>
    </div>
  );
}
