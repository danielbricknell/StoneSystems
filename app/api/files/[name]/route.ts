import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { readUploadedFile } from "@/lib/storage";

export const dynamic = "force-dynamic";

// A job photo or document, for signed-in people only (the Blob store is
// private).
export async function GET(_request: Request, { params }: { params: { name: string } }) {
  if (!(await getSession())) return new NextResponse("Not signed in", { status: 401 });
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
