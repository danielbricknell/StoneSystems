import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { canBeChosen } from "@/lib/customers";
import { requirePermissionOrRedirect } from "@/lib/permissions";
import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { createJob } from "../actions";
import { getSetting } from "@/lib/settings";
import { businessDateString } from "@/lib/time";
import { usualHours } from "@/lib/visits";
import { JobForm } from "./JobForm";

export default async function NewJobPage({ searchParams }: { searchParams: { customer?: string } }) {
  await requirePermissionOrRedirect("edit_jobs", "/jobs");

  const [customers, team, settings, recurringBilling] = await Promise.all([
    prisma.customer.findMany({
      where: canBeChosen(),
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
    getSetting("schedule.view"),
    getSetting("billing.recurring"),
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
          usual={usualHours(settings)}
          recurringMonths={settings.recurringMonths}
          recurringBilling={recurringBilling}
          today={businessDateString()}
          initialCustomerId={initial}
          action={createJob}
          cancelHref={initial ? `/customers/${initial}` : "/jobs"}
        />
      )}
    </main>
  );
}
