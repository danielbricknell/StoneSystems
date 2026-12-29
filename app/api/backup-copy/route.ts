import { NextResponse } from "next/server";
import { listBackups } from "@/lib/backup";
import { isBackupCopyRequest } from "@/lib/backup-copy-auth";

export const dynamic = "force-dynamic";

// Lists the saved backups for the off-site copy (see lib/backup-copy-auth.ts).
export async function GET(request: Request) {
  if (!isBackupCopyRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ files: await listBackups() }, { headers: { "Cache-Control": "no-store" } });
}
