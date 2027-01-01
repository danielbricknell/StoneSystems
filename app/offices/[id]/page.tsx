import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { updateDepot } from "../actions";
import { DepotForm } from "../new/DepotForm";
import { pageLevel } from "@/lib/permissions";

export default async function EditDepotPage({ params }: { params: { id: string } }) {
  await pageLevel("offices", "edit");
  const depot = await prisma.depot.findUnique({ where: { id: params.id } }).catch(() => null);
  if (!depot) notFound();
  const technicians = await prisma.user.findMany({
    where: {
      OR: [{ active: true, email: { not: SYSTEM_USER_EMAIL } }, { id: depot.assignedUserId ?? undefined }].slice(
        0,
        depot.assignedUserId ? 2 : 1,
      ),
    },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true },
  });

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Office</h1>
      </div>
      <DepotForm technicians={technicians} depot={depot} action={updateDepot.bind(null, depot.id)} />
    </main>
  );
}
