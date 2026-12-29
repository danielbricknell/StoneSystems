"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { disconnectJobber } from "@/lib/testing/jobber";

async function requireAdmin() {
  const session = await requireSession();
  if (!isAdminRole(session.roleName)) throw new Error("Only administrators can use the Testing page.");
  return session;
}

export async function disconnectFromJobber() {
  await requireAdmin();
  await disconnectJobber();
  redirect("/testing?disconnected=1");
}
