import Link from "next/link";
import { accessLabel, readPermissions } from "@/lib/permission-rules";
import { prisma } from "@/lib/prisma";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { pageAdmin } from "@/lib/permissions";

export default async function UsersPage({ searchParams }: { searchParams: { saved?: string } }) {
  await pageAdmin();
  const users = await prisma.user.findMany({
    where: { email: { not: SYSTEM_USER_EMAIL } },
    orderBy: { fullName: "asc" },
    include: { depot: true },
  });

  return (
    <div>
      <div className="page-header">
        <h1>Manage Team</h1>
        <Link href="/users/new" className="btn">
          New Team Member
        </Link>
      </div>

      {searchParams.saved && (
        <p className="notice notice-success" role="status">
          Team member saved.
        </p>
      )}

      {users.length === 0 ? (
        <p className="empty">No team members yet.</p>
      ) : (
        <table className="table-clickable">
          <thead>
            <tr>
              <th>Name</th>
              <th>Permissions</th>
              <th>Office</th>
              <th>Email</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  <Link href={`/users/${user.id}`} className="row-link">
                    {user.fullName}
                  </Link>
                </td>
                <td>{accessLabel({ admin: user.isAdmin, permissions: readPermissions(user.permissions) })}</td>
                <td>{user.depot.name}</td>
                <td>{user.email}</td>
                <td>
                  {user.active ? (
                    <span className="badge badge-success">Active</span>
                  ) : (
                    <span className="badge badge-danger">Inactive</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
