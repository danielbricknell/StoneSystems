import { NextResponse } from "next/server";
import { readBackup } from "@/lib/backup";
import { isBackupCopyRequest } from "@/lib/backup-copy-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Downloads one backup for the off-site copy (see lib/backup-copy-auth.ts).
export async function GET(request: Request, { params }: { params: { name: string } }) {
  if (!isBackupCopyRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await readBackup(params.name);
  if (!body) return NextResponse.json({ error: "not found" }, { status: 404 });
  return new NextResponse(body as BodyInit, {
    headers: {
      "Content-Type": "application/gzip",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
