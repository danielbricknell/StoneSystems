import Link from "next/link";
import { ListFilters } from "@/components/ListFilters";
import { activePeople, pageHub } from "@/lib/hub";
import { matchesSearch, param, sortRows, type SearchParams } from "@/lib/list-params";
import { allows } from "@/lib/permission-rules";
import { prisma } from "@/lib/prisma";
import { formatShortDate } from "@/lib/time";
import { nextNumber, toolLabel } from "@/lib/tools";
import { addTruckTool, holdTool } from "../actions";
import { ToolForm } from "../ToolForm";
import { ToolButton } from "../ToolHold";

const PATH = "/hub/tools";

// The tools someone has: company tools signed out to them, then what's kept
// in their truck. Managers can choose anyone, or a truck without a driver.
export default async function ToolsPage({ searchParams }: { searchParams: SearchParams }) {
  const { userId, access, manages } = await pageHub();
  const q = param(searchParams, "q");

  const [people, driverless] = manages
    ? await Promise.all([
        activePeople(),
        // A truck still assigned to someone who left has no driver either.
        prisma.depot.findMany({
          where: { type: "vehicle", OR: [{ assignedUserId: null }, { assignedUser: { active: false } }] },
          orderBy: { name: "asc" },
        }),
      ])
    : [[], []];
  const asked = param(searchParams, "show");
  const truck = driverless.find((depot) => depot.id === asked);
  const person = people.find((p) => p.id === asked && p.id !== userId);
  const personId = truck ? null : (person?.id ?? userId);

  const [trucks, signedOut] = await Promise.all([
    prisma.depot.findMany({
      where: { type: "vehicle", ...(truck ? { id: truck.id } : { assignedUserId: personId }) },
      orderBy: { name: "asc" },
      include: { tools: { where: { active: true, company: false } } },
    }),
    personId
      ? prisma.tool.findMany({ where: { company: true, active: true, holderId: personId }, include: { depot: true } })
      : [],
  ]);
  const whose = person ? `${person.fullName} has` : "You have";

  return (
    <>
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search tools"
        filters={
          manages
            ? [
                {
                  name: "show",
                  label: "Showing",
                  value: truck?.id ?? person?.id ?? "",
                  options: [
                    { value: "", label: "Me" },
                    ...people.filter((p) => p.id !== userId).map((p) => ({ value: p.id, label: p.fullName })),
                    ...driverless.map((depot) => ({ value: depot.id, label: `${depot.name} (no driver)` })),
                  ],
                },
              ]
            : []
        }
      />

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
                  <ToolButton action={holdTool.bind(null, tool.id)} label="Sign in" from={tool.holderId!} secondary />
                </li>
              ))}
          </ul>
        </section>
      )}

      {trucks.length === 0 && (
        <p className="empty">
          {whose} no truck assigned.{" "}
          {allows(access, "offices", "edit") ? (
            <>
              Assign one in <Link href="/offices">Offices</Link>.
            </>
          ) : (
            "Ask the office to assign one."
          )}
        </p>
      )}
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
