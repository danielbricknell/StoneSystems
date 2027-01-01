import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readUploadedFile } from "@/lib/storage";
import { getAccess } from "@/lib/permissions";
import { allows, isOn } from "@/lib/permission-rules";

export const dynamic = "force-dynamic";

// Without access to all files: what's on their own jobs, and what they added.
// Receipts go with expenses.
async function maySee(userId: string, name: string): Promise<boolean> {
  const access = await getAccess(userId);
  const ending = { endsWith: `/${name}` };
  const receipt = await prisma.expense.findFirst({ where: { receiptUrl: ending }, select: { enteredBy: true } });
  if (receipt) return receipt.enteredBy === userId || allows(access, "expenses", "all");
  if (isOn(access, "files")) return true;
  const own = await prisma.jobAttachment.count({
    where: { fileUrl: ending, OR: [{ uploadedBy: userId }, { job: { appointments: { some: { team: { some: { userId } } } } } }] },
  });
  return own > 0;
}

// A job photo or document, for signed-in people only (the Blob store is
// private).
export async function GET(_request: Request, { params }: { params: { name: string } }) {
  const session = await getSession();
  if (!session) return new NextResponse("Not signed in", { status: 401 });
  if (!(await maySee(session.userId, params.name))) return new NextResponse("Not found", { status: 404 });
  const file = await readUploadedFile(params.name);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(file.body as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      // Private to this browser; file names never change, so it can keep it.
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
