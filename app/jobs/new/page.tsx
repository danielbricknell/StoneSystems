import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { createJob } from "../actions";
import { JobForm } from "./JobForm";

export default async function NewJobPage({ searchParams }: { searchParams: { customer?: string } }) {
  await requirePermissionOrRedirect("edit_jobs", "/jobs");

  const [customers, team] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        properties: { orderBy: { createdAt: "asc" }, select: { id: true, label: true, address: true } },
      },
    }),
    prisma.user.findMany({
      where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
  ]);
  const initial = customers.find((customer) => customer.id === searchParams.customer)?.id;

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>New Job</h1>
      </div>

      {customers.length === 0 ? (
        <p className="empty">
          Add a customer (with a property) before creating a job. <Link href="/customers/new">New customer →</Link>
        </p>
      ) : (
        <JobForm
          customers={customers}
          team={team}
          initialCustomerId={initial}
          action={createJob}
          cancelHref={initial ? `/customers/${initial}` : "/jobs"}
        />
      )}
    </main>
  );
}
