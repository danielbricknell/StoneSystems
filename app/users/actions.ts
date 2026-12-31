"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { numberOrNull, str } from "@/lib/form-data";

function laborCostFrom(formData: FormData) {
  const cost = numberOrNull(formData, "laborCostPerHour");
  return cost === null ? null : Math.max(cost, 0);
}

function isDuplicateEmail(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export async function createUser(formData: FormData) {
  await requirePermission("manage_users");

  const fullName = str(formData, "fullName");
  const email = str(formData, "email");
  const password = str(formData, "password");
  const roleId = str(formData, "roleId");
  const depotId = str(formData, "depotId");

  if (!fullName || !email || !password || !roleId || !depotId) {
    throw new Error("Name, email, password, role, and office are required");
  }

  const passwordHash = await bcrypt.hash(password, 10);

  let duplicate = false;
  try {
    await prisma.user.create({
      data: { fullName, email, passwordHash, phone: str(formData, "phone"), roleId, depotId, laborCostPerHour: laborCostFrom(formData) },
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
  const session = await requirePermission("manage_users");

  const fullName = str(formData, "fullName");
  const email = str(formData, "email");
  const roleId = str(formData, "roleId");
  const depotId = str(formData, "depotId");
  const password = str(formData, "password");
  if (!fullName || !email || !roleId || !depotId) {
    throw new Error("Name, email, role, and office are required");
  }
  if (password && password.length < 8) throw new Error("The password needs at least 8 characters");

  // An admin changing their own role could leave nobody able to undo it.
  const current = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (userId === session.userId && roleId !== current.roleId) redirect(`/users/${userId}?error=self`);

  let duplicate = false;
  try {
    await prisma.user.update({
      where: { id: userId },
      data: {
        fullName,
        email,
        phone: str(formData, "phone"),
        roleId,
        depotId,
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
  const session = await requirePermission("manage_users");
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
