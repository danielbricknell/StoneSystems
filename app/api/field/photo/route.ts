import { NextRequest, NextResponse } from "next/server";
import type { AttachmentCategory } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { changeTime, UUID } from "@/lib/field-sync";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// Phones shrink photos before sending; Vercel refuses request bodies over
// 4.5 MB (technical limit, not a business setting).
const MAX_BYTES = 4 * 1024 * 1024;
const CATEGORIES: AttachmentCategory[] = ["before_photo", "after_photo", "document"];

// One photo taken in My Visits (possibly offline), sent when there's signal.
// The phone's id for it is stored, so a retried upload never adds it twice.
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const id = form?.get("id");
  const jobId = form?.get("jobId");
  const at = form?.get("at");
  const category = form?.get("category");
  const file = form?.get("file");
  const reject = (message: string) =>
    NextResponse.json({ id, status: "rejected", message }, { headers: { "Cache-Control": "no-store" } });

  if (!(await can(session.userId, "notes", "edit"))) return reject("You don't have permission to add photos.");
  if (typeof id !== "string" || !UUID.test(id) || typeof jobId !== "string" || !UUID.test(jobId) || typeof at !== "string" || Number.isNaN(Date.parse(at))) {
    return reject("The photo couldn't be read.");
  }
  if (!(file instanceof File) || file.size === 0 || !file.type.startsWith("image/")) {
    return reject("That file isn't a photo.");
  }
  if (file.size > MAX_BYTES) return reject("The photo is too large.");

  if (await prisma.jobAttachment.findUnique({ where: { clientChangeId: id } })) {
    return NextResponse.json({ id, status: "duplicate" });
  }
  const job = await prisma.job.findUnique({ where: { id: jobId }, select: { id: true } });
  if (!job) return reject("The job no longer exists.");

  try {
    const fileUrl = await saveUploadedFile(file);
    await prisma.jobAttachment.create({
      data: {
        jobId,
        fileUrl,
        uploadedBy: session.userId,
        category: CATEGORIES.includes(category as AttachmentCategory) ? (category as AttachmentCategory) : null,
        clientChangeId: id,
        createdAt: changeTime(at, new Date()).time,
      },
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return NextResponse.json({ id, status: "duplicate" });
    console.error("Photo upload failed", err);
    return NextResponse.json({ id, status: "retry" }, { status: 500 });
  }
  return NextResponse.json({ id, status: "applied" });
}
