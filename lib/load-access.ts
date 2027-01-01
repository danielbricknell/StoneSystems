import { prisma } from "./prisma";
import { readPermissions, type Access } from "./permission-rules";

/** What this person may do, as it's stored now. Pages and actions use getAccess (lib/permissions.ts), which asks once per request. */
export async function loadAccess(userId: string): Promise<Access> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { active: true, isAdmin: true, permissions: true } });
  // Gone or deactivated since they signed in: nothing, and the page sends them to log in.
  if (!user?.active) return { admin: false, permissions: readPermissions(null) };
  return { admin: user.isAdmin, permissions: readPermissions(user.permissions) };
}
