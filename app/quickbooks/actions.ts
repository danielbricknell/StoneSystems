"use server";

import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { prisma } from "@/lib/prisma";
import { disconnect, fetchCompanyName, getConnection } from "@/lib/qbo";

async function requireAdmin() {
  const session = await requireSession();
  if (!isAdminRole(session.roleName)) throw new Error("Only admins can manage QuickBooks.");
}

export async function disconnectQuickBooks() {
  await requireAdmin();
  await disconnect();
  redirect("/quickbooks?disconnected=1");
}

// Makes a real API call (refreshing the token if needed) to prove the
// connection works, and refreshes the stored company name.
export async function testQuickBooks() {
  await requireAdmin();
  let query = "tested=1";
  try {
    const name = await fetchCompanyName();
    const connection = await getConnection();
    if (connection && name) {
      await prisma.qboConnection.update({ where: { id: connection.id }, data: { companyName: name } });
    }
  } catch (err) {
    console.error("QuickBooks test failed:", err);
    query = "error=test";
  }
  redirect(`/quickbooks?${query}`);
}
