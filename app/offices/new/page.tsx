import { prisma } from "@/lib/prisma";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { createDepot } from "../actions";
import { DepotForm } from "./DepotForm";
import { pageLevel } from "@/lib/permissions";

export default async function NewDepotPage() {
  await pageLevel("offices", "edit");
  const technicians = await prisma.user.findMany({
    where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
    orderBy: { fullName: "asc" },
  });

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Office</h1>
      </div>

      <DepotForm action={createDepot} technicians={technicians.map((tech) => ({ id: tech.id, fullName: tech.fullName }))} />
    </main>
  );
}
