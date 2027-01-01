import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ConfirmButton";
import { isId } from "@/lib/form-data";
import { pageHubManager } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { dropAutoTask, saveAutoTask } from "../../../task-actions";
import { AutoForm } from "../AutoForm";

export default async function AutomaticTaskPage({ params }: { params: { id: string } }) {
  await pageHubManager();
  const auto = isId(params.id) ? await prisma.autoTask.findUnique({ where: { id: params.id } }) : null;
  if (!auto) notFound();
  return (
    <div className="narrow">
      <Link href="/hub/tasks/automatic" className="back-link" aria-label="Back to Automatic tasks">
        ‹
      </Link>
      <h2>{auto.title}</h2>
      <AutoForm action={saveAutoTask.bind(null, auto.id)} auto={auto} />
      <ConfirmButton
        action={dropAutoTask.bind(null, auto.id)}
        label="Remove Automatic Task"
        confirmLabel="Remove"
        question={`Take ${auto.title} off everyone's list? Finished checks are kept.`}
      />
    </div>
  );
}
