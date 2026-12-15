import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { ConfirmButton } from "@/components/ConfirmButton";
import { setUserActive, updateUser } from "../actions";
import { UserFields } from "../UserFields";
import { USER_ERRORS } from "../errors";

export default async function EditUserPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { error?: string };
}) {
  const session = await requireSession();
  const [user, roles] = await Promise.all([
    prisma.user.findUnique({ where: { id: params.id } }).catch(() => null),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
  ]);
  if (!user || user.email === SYSTEM_USER_EMAIL) notFound();
  const depots = await prisma.depot.findMany({
    where: { OR: [{ type: "office" }, { id: user.depotId }] },
    orderBy: { name: "asc" },
  });

  return (
    <div>
      <div className="page-header">
        <h1>{user.fullName}</h1>
        <Link href="/users">← Manage Team</Link>
      </div>
      {searchParams.error && (
        <p className="notice notice-danger" role="alert">
          {USER_ERRORS[searchParams.error] ?? "Not saved."}
        </p>
      )}
      {!user.active && (
        <p className="notice notice-danger">
          Inactive: they can&apos;t log in, and they&apos;re hidden from the Schedule. Their past work is kept.
        </p>
      )}
      <form action={updateUser.bind(null, user.id)} className="card stack">
        <UserFields user={{ ...user, laborCostPerHour: user.laborCostPerHour?.toNumber() ?? null }} roles={roles} depots={depots} />
        <p className="meta">A changed role takes full effect the next time they log in.</p>
        <div>
          <button type="submit" className="btn">
            Save Changes
          </button>
        </div>
      </form>
      {user.id !== session.userId && (
        <ConfirmButton
          action={setUserActive.bind(null, user.id, !user.active)}
          label={user.active ? "Deactivate" : "Reactivate"}
          confirmLabel={user.active ? "Deactivate" : "Reactivate"}
          question={user.active ? `Stop ${user.fullName} from logging in?` : `Let ${user.fullName} log in again?`}
          className={user.active ? "btn-danger" : "btn btn-secondary"}
        />
      )}
    </div>
  );
}
