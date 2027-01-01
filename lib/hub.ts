// Who may open the Employee Hub, and who runs it for everyone. Server-only.

import { redirect } from "next/navigation";
import { requireSession } from "./auth";
import { SYSTEM_USER_EMAIL } from "./constants";
import { isOn, type Access } from "./permission-rules";
import { getAccess } from "./permissions";
import { prisma } from "./prisma";
import { getSetting } from "./settings";

export type Hub = { userId: string; access: Access; manages: boolean };

/** Administrators always; everyone else once it's opened in Settings → Employee Hub. */
export async function hubIsOpenTo(access: Access): Promise<boolean> {
  return access.admin || (await getSetting("hub.openToEveryone"));
}

/** Sees and changes everyone's, not only their own. */
export const managesHub = (access: Access): boolean => isOn(access, "hub");

async function loadHub(): Promise<Hub | null> {
  const { userId } = await requireSession();
  const access = await getAccess(userId);
  return (await hubIsOpenTo(access)) ? { userId, access, manages: managesHub(access) } : null;
}

/** For pages: goes Home instead. */
export async function pageHub(): Promise<Hub> {
  return (await loadHub()) ?? redirect("/");
}

/** For pages only managers see. */
export async function pageHubManager(): Promise<Hub> {
  const hub = await pageHub();
  return hub.manages ? hub : redirect("/hub");
}

/** For actions: stops with an error. */
export async function requireHub(): Promise<Hub> {
  const hub = await loadHub();
  if (!hub) throw new Error("You don't have permission to do that.");
  return hub;
}

export async function requireHubManager(): Promise<Hub> {
  const hub = await requireHub();
  if (!hub.manages) throw new Error("You don't have permission to do that.");
  return hub;
}

/** The team, for choosing someone. */
export function activePeople(): Promise<{ id: string; fullName: string }[]> {
  return prisma.user.findMany({
    where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true },
  });
}

/** The page a tool is listed on. A truck whose driver has left is listed by itself. */
export function toolList(tool: {
  company: boolean;
  depotId: string;
  depot: { assignedUser: { id: string; active: boolean } | null };
}): string {
  if (tool.company) return "/hub/company-tools";
  const driver = tool.depot.assignedUser;
  return `/hub/tools?show=${driver?.active ? driver.id : tool.depotId}`;
}
