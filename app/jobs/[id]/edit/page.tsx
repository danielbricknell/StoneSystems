import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { updateJob } from "../../actions";
import { JobForm } from "../../new/JobForm";
import { pageLevel } from "@/lib/permissions";

export default async function EditJobPage({ params }: { params: { id: string } }) {
  await pageLevel("jobs", "edit");
  const job = await prisma.job
    .findUnique({
      where: { id: params.id },
      include: {
        customer: {
          select: {
            id: true,
            name: true,
            properties: { orderBy: { createdAt: "asc" }, select: { id: true, label: true, address: true } },
          },
        },
      },
    })
    .catch(() => null);
  if (!job) notFound();

  return (
    <main className="narrow">
      <div className="page-header">
        <h1>Edit Job</h1>
      </div>
      <JobForm
        customers={[job.customer]}
        job={{
          customerId: job.customerId,
          propertyId: job.propertyId,
          title: job.title,
          description: job.description,
        }}
        action={updateJob.bind(null, job.id)}
        cancelHref={`/jobs/${job.id}`}
      />
    </main>
  );
}
