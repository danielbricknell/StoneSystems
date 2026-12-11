import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/roles";
import { readBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";

// Downloads one database backup (Settings → Backups). Admins only: a backup
// holds every customer, invoice and login in the database.
export async function GET(_request: Request, { params }: { params: { name: string } }) {
  const session = await getSession();
  if (!session || !isAdminRole(session.roleName)) {
    return new NextResponse("Not allowed", { status: 403 });
  }
  const body = await readBackup(params.name);
  if (!body) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(body as BodyInit, {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${params.name}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
