"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { numberOrNull, str } from "@/lib/form-data";
import { requireAdmin } from "@/lib/permissions";
import { readPermissions } from "@/lib/permission-rules";

function laborCostFrom(formData: FormData) {
  const cost = numberOrNull(formData, "laborCostPerHour");
  return cost === null ? null : Math.max(cost, 0);
}

function accessFrom(formData: FormData) {
  let sent: unknown = null;
  try {
    sent = JSON.parse(String(formData.get("permissions")));
  } catch {
    // Unreadable counts as nothing allowed.
  }
  return { isAdmin: formData.get("isAdmin") === "on", permissions: readPermissions(sent) };
}

function isDuplicateEmail(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export async function createUser(formData: FormData) {
  await requireAdmin();

  const fullName = str(formData, "fullName");
  const email = str(formData, "email");
  const password = str(formData, "password");
  const depotId = str(formData, "depotId");

  if (!fullName || !email || !password || !depotId) {
    throw new Error("Name, email, password and office are required");
  }

  const passwordHash = await bcrypt.hash(password, 10);
  // The old roles aren't used any more, but every person still needs one.
  const role = await prisma.role.findFirstOrThrow({ orderBy: [{ name: "asc" }] });

  let duplicate = false;
  try {
    await prisma.user.create({
      data: { fullName, email, passwordHash, phone: str(formData, "phone"), depotId, laborCostPerHour: laborCostFrom(formData), ...accessFrom(formData), roleId: role.id },
    });
  } catch (err) {
    if (!isDuplicateEmail(err)) throw err;
    duplicate = true;
  }
  if (duplicate) redirect("/users/new?error=email");

  revalidatePath("/users");
  redirect("/users");
}

export async function updateUser(userId: string, formData: FormData) {
  const session = await requireAdmin();

  const fullName = str(formData, "fullName");
  const email = str(formData, "email");
  const depotId = str(formData, "depotId");
  const password = str(formData, "password");
  if (!fullName || !email || !depotId) {
    throw new Error("Name, email and office are required");
  }
  if (password && password.length < 8) throw new Error("The password needs at least 8 characters");

  // Nobody changes their own permissions: that could leave no one able to undo it.

  let duplicate = false;
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        fullName,
        email,
        phone: str(formData, "phone"),
        depotId,
        ...(userId === session.userId ? {} : accessFrom(formData)),
        laborCostPerHour: laborCostFrom(formData),
        ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}),
      },
    });
  } catch (err) {
    if (!isDuplicateEmail(err)) throw err;
    duplicate = true;
  }
  if (duplicate) redirect(`/users/${userId}?error=email`);

  revalidatePath("/users");
  revalidatePath("/schedule");
  redirect("/users?saved=1");
}

// People are never deleted: their visits, time and notes stay on record.
export async function setUserActive(userId: string, active: boolean) {
  const session = await requireAdmin();
  if (userId === session.userId) redirect(`/users/${userId}?error=self`);

  if (!active) {
    const [visits, assessments, clockedIn] = await Promise.all([
      prisma.appointment.count({
        where: {
          team: { some: { userId } },
          OR: [{ endTime: { gte: new Date() } }, { endTime: null }], // also those without a date yet
          status: { not: "done" },
        },
      }),
      prisma.assessment.count({
        where: { team: { some: { userId } }, completedAt: null, OR: [{ endTime: { gte: new Date() } }, { endTime: null }] },
      }),
      prisma.timeEntry.count({ where: { userId, clockOut: null } }),
    ]);
    if (visits + assessments > 0) redirect(`/users/${userId}?error=visits`);
    if (clockedIn > 0) redirect(`/users/${userId}?error=clock`);
  }

  await prisma.user.update({ where: { id: userId }, data: { active } });
  revalidatePath("/users");
  revalidatePath("/schedule");
  redirect("/users?saved=1");
}
