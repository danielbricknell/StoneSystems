// Who may open the Employee Hub, and who runs it for everyone. Server-only.

import { redirect } from "next/navigation";
import { requireSession } from "./auth";
import { SYSTEM_USER_EMAIL } from "./constants";
import { isOn, type Access } from "./permission-rules";
import { getAccess } from "./permissions";
import { countNewNeeds } from "./need-records";
import { prisma } from "./prisma";
import { getSetting } from "./settings";

export type Hub = { userId: string; access: Access; manages: boolean };

/** Administrators always; everyone else once it's opened in Settings → Employee Hub. */
export async function hubIsOpenTo(access: Access): Promise<boolean> {
  return access.admin || (await getSetting("hub.openToEveryone"));
}

/** Sees and changes everyone's, not only their own. */
export const managesHub = (access: Access): boolean => isOn(access, "hub");

/** For the menus: whether it's open to them, and for managers how many needs are new. */
export async function hubMenu(access: Access): Promise<{ open: boolean; needs: number }> {
  const open = await hubIsOpenTo(access);
  return { open, needs: open && managesHub(access) ? await countNewNeeds() : 0 };
}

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

/** A hub page showing this truck: under its driver, or by itself when they've left or there is none. */
export const truckHref = (path: string, depotId: string, driver: { id: string; active: boolean } | null): string =>
  `${path}?show=${driver?.active ? driver.id : depotId}`;

/** The page a tool is listed on. */
export function toolList(tool: {
  company: boolean;
  depotId: string;
  depot: { assignedUser: { id: string; active: boolean } | null };
}): string {
  return tool.company ? "/hub/company-tools" : truckHref("/hub/tools", tool.depotId, tool.depot.assignedUser);
}

/**
 * Whose trucks to show. Everyone sees their own; a manager can choose someone
 * else, or a truck without a driver (`asked`, from the address).
 */
export async function whoseTrucks({ userId, manages }: Hub, asked: string) {
  const [people, driverless] = manages
    ? await Promise.all([
        activePeople(),
        // A truck still assigned to someone who left has no driver either.
        prisma.depot.findMany({
          where: { type: "vehicle", OR: [{ assignedUserId: null }, { assignedUser: { active: false } }] },
          orderBy: { name: "asc" },
        }),
      ])
    : [[], []];
  const truck = driverless.find((depot) => depot.id === asked);
  const person = people.find((p) => p.id === asked && p.id !== userId); // someone else
  const personId = truck ? null : (person?.id ?? userId);
  return {
    person,
    personId,
    trucks: { type: "vehicle" as const, ...(truck ? { id: truck.id } : { assignedUserId: personId }) },
    filters: manages
      ? [
          {
            name: "show",
            label: "Showing",
            value: truck?.id ?? person?.id ?? "",
            options: [
              { value: "", label: "Me" },
              ...people.filter((p) => p.id !== userId).map((p) => ({ value: p.id, label: p.fullName })),
              ...driverless.map((depot) => ({ value: depot.id, label: `${depot.name} (no driver)` })),
            ],
          },
        ]
      : [],
  };
}
