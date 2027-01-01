import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ConfirmButton";
import { pageHubManager } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/time";
import { toolLabel } from "@/lib/tools";
import { removeTool, saveTool } from "../../actions";
import { ToolForm } from "../../ToolForm";

// One tool, for managers: change it, move it, take it off the list, and who has had it.
export default async function ToolPage({ params }: { params: { id: string } }) {
  await pageHubManager();
  const tool = await prisma.tool
    .findUnique({
      where: { id: params.id },
      include: { depot: true, moves: { orderBy: [{ movedAt: "desc" }, { id: "desc" }], include: { holder: true, movedBy: true } } },
    })
    .catch(() => null);
  if (!tool?.active) notFound();
  const places = await prisma.depot.findMany({
    where: { type: tool.company ? "office" : "vehicle" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  const back = tool.company ? "/hub/company-tools" : `/hub/tools?show=${tool.depot.assignedUserId ?? tool.depotId}`;

  return (
    <div className="narrow">
      <Link href={back} className="back-link">
        ← {tool.company ? "Company Tools" : `Tools in ${tool.depot.name}`}
      </Link>
      <h2>
        {tool.company ? tool.number : toolLabel(tool.number, tool.depot.toolPrefix)} {tool.description}
      </h2>
      <ToolForm
        action={saveTool.bind(null, tool.id)}
        tool={{ number: tool.number, description: tool.description, depotId: tool.depotId }}
        places={places}
        placeLabel={tool.company ? "Office" : "Kept in"}
      />
      {tool.company && (
        <div className="card">
          <p className="section-title">Who has had it</p>
          {tool.moves.length === 0 ? (
            <p className="meta">Nobody has signed it out yet.</p>
          ) : (
            <ul className="tool-history">
              {tool.moves.map((move) => (
                <li key={move.id}>
                  {move.holder ? `Signed out to ${move.holder.fullName}` : "Signed back in"}
                  <span className="meta">
                    {formatDateTime(move.movedAt)}
                    {move.movedById !== move.holderId && ` by ${move.movedBy.fullName}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ConfirmButton
        action={removeTool.bind(null, tool.id)}
        label="Remove Tool"
        confirmLabel="Remove"
        question={`Take ${tool.description} off the list?`}
      />
    </div>
  );
}
