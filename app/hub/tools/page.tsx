import Link from "next/link";
import { ListFilters } from "@/components/ListFilters";
import { pageHub, whoseTrucks } from "@/lib/hub";
import { matchesSearch, param, sortRows, type SearchParams } from "@/lib/list-params";
import { prisma } from "@/lib/prisma";
import { formatShortDate } from "@/lib/time";
import { nextNumber, toolLabel } from "@/lib/tools";
import { addTruckTool, holdTool } from "../actions";
import { ToolForm } from "../ToolForm";
import { ActionButton } from "../ActionButton";
import { Figures } from "../Figures";
import { NoTruck } from "../NoTruck";

const PATH = "/hub/tools";

// The tools someone has: company tools signed out to them, then what's kept
// in their truck. Managers can choose anyone, or a truck without a driver.
export default async function ToolsPage({ searchParams }: { searchParams: SearchParams }) {
  const hub = await pageHub();
  const { manages } = hub;
  const q = param(searchParams, "q");
  const { person, personId, trucks: where, filters } = await whoseTrucks(hub, param(searchParams, "show"));

  const [trucks, signedOut] = await Promise.all([
    prisma.depot.findMany({
      where,
      orderBy: { name: "asc" },
      include: { tools: { where: { active: true, company: false } } },
    }),
    personId
      ? prisma.tool.findMany({ where: { company: true, active: true, holderId: personId }, include: { depot: true } })
      : [],
  ]);

  return (
    <>
      <Figures personId={personId} trucks={where} show={filters[0]?.value} />
      <ListFilters action={PATH} q={q} searchLabel="Search tools" filters={filters} />

      {signedOut.length > 0 && (
        <section className="hub-section">
          <h2 className="list-heading">
            Company tools {person ? `${person.fullName} has` : "you have"} <span className="meta">({signedOut.length})</span>
          </h2>
          <ul className="tool-list card">
            {sortRows(signedOut, (tool) => tool.number, "asc")
              .filter((tool) => matchesSearch(q, [tool.number, tool.description]))
              .map((tool) => (
                <li key={tool.id}>
                  <span className="tool-number">{tool.number}</span>
                  <span className="tool-what">
                    {tool.description}
                    <span className="meta">
                      {tool.depot.name}
                      {tool.heldSince && ` · signed out ${formatShortDate(tool.heldSince)}`}
                    </span>
                  </span>
                  <ActionButton action={holdTool.bind(null, tool.id)} label="Sign in" from={tool.holderId!} secondary />
                </li>
              ))}
          </ul>
        </section>
      )}

      {trucks.length === 0 && <NoTruck person={person} access={hub.access} />}
      {trucks.map((depot) => {
        const tools = sortRows(depot.tools, (tool) => tool.number, "asc");
        const shown = tools.filter((tool) => matchesSearch(q, [toolLabel(tool.number, depot.toolPrefix), tool.description]));
        return (
          <section key={depot.id} className="hub-section">
            <h2 className="list-heading">
              Tools in {depot.name} <span className="meta">({tools.length})</span>
            </h2>
            {shown.length === 0 ? (
              <p className="empty">{tools.length === 0 ? "No tools listed for this truck yet." : "No tools match."}</p>
            ) : (
              <ul className="tool-list card">
                {shown.map((tool) => (
                  <li key={tool.id}>
                    <span className="tool-number">{toolLabel(tool.number, depot.toolPrefix)}</span>
                    <span className="tool-what">{tool.description}</span>
                    {manages && (
                      <Link href={`/hub/tools/${tool.id}`} className="btn-text" aria-label={`Edit ${tool.description}`}>
                        Edit
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {manages && (
              <details className="add-panel">
                <summary className="btn btn-secondary">Add Tool</summary>
                <ToolForm action={addTruckTool.bind(null, depot.id)} next={nextNumber(tools.map((tool) => tool.number))} />
              </details>
            )}
          </section>
        );
      })}
    </>
  );
}
