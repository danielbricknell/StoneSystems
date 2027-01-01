"use server";

import { randomUUID } from "crypto";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TESTING_KINDS, setSetting } from "@/lib/settings";
import { saveUploadedFile } from "@/lib/storage";
import { disconnectJobber } from "@/lib/testing/jobber";
import { disconnectRealQuickBooks } from "@/lib/testing/quickbooks";
import { STATUSES } from "@/lib/testing/labels";
import { getAccess } from "@/lib/permissions";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // what the server accepts in one form

async function requireAdmin() {
  const session = await requireSession();
  if (!(await getAccess(session.userId)).admin) throw new Error("Only administrators can use the Testing page.");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, select: { fullName: true } });
  return { userId: session.userId, author: user.fullName };
}

const text = (formData: FormData, key: string, max: number) => String(formData.get(key) ?? "").trim().slice(0, max);

export async function disconnectFromJobber() {
  await requireAdmin();
  await disconnectJobber();
  redirect("/testing?disconnected=1");
}

export async function disconnectFromQuickBooks() {
  await requireAdmin();
  await disconnectRealQuickBooks();
  redirect("/testing?qb_disconnected=1");
}

/** Gives one or several rows a status, with a note. */
export async function updateFindings(formData: FormData) {
  const { author } = await requireAdmin();
  const back = text(formData, "back", 500);
  const path = back.startsWith("/testing") ? back : "/testing";
  const done = (query: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${query}`);

  const ids = formData.getAll("id").map(String).filter((id) => /^[0-9a-f-]{36}$/.test(id));
  const status = STATUSES.find((s) => s.value === formData.get("status"));
  const note = text(formData, "note", 2000);
  if (ids.length === 0) done("error=none");
  if (!status) return done("error=status");
  if (status.value === "explained" && !note) done("error=note");

  const findings = await prisma.testingFinding.findMany({ where: { id: { in: ids } } });
  await prisma.$transaction(
    findings.map((finding) => {
      const moved = finding.status !== status.value ? `${status.label}.` : "";
      const body = [moved, note].filter(Boolean).join(" ");
      const explained = status.value === "explained";
      return prisma.testingFinding.update({
        where: { id: finding.id },
        data: {
          status: status.value,
          explainedTheirs: explained ? finding.theirs : null,
          explainedOurs: explained ? finding.ours : null,
          notes: body ? { create: { author, body } } : undefined,
        },
      });
    }),
  );
  done("updated=1");
}

export async function reportProblem(formData: FormData) {
  const { author } = await requireAdmin();
  const label = text(formData, "what", 150);
  const details = text(formData, "details", 4000);
  const file = formData.get("file");
  if (!label) redirect("/testing/report?error=what");
  let fileUrl: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES || !/^image\/(png|jpeg|webp|gif|heic)$/.test(file.type)) redirect("/testing/report?error=file");
    fileUrl = await saveUploadedFile(file);
  }
  const { id } = await prisma.testingFinding.create({
    data: {
      kind: "report", externalId: randomUUID(), field: "Reported", label, fileUrl,
      notes: { create: { author, body: details || "Reported." } },
    },
  });
  redirect(`/testing/${id}?reported=1`);
}

export async function saveTestingSettings(formData: FormData) {
  const { userId } = await requireAdmin();
  const known = TESTING_KINDS.map((k) => k.value as string);
  await setSetting("testing.jobber", { daily: formData.get("daily") === "on", kinds: formData.getAll("kinds").map(String), known }, userId);
  redirect("/testing?saved=1");
}
