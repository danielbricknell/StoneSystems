import Link from "next/link";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ShowMore, isFiltered } from "@/components/ListParts";
import { activePeople, pageHub } from "@/lib/hub";
import { PAGE_SIZE, matchesSearch, param, rowsToShow, sortRows, type SearchParams } from "@/lib/list-params";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { formatShortDate } from "@/lib/time";
import { nextNumber } from "@/lib/tools";
import { addCompanyTool, holdTool, putToolBack } from "../actions";
import { MyFigures } from "../Figures";
import { ToolForm } from "../ToolForm";
import { ActionButton } from "../ActionButton";
import { ToolHold } from "../ToolHold";

const PATH = "/hub/company-tools";

// The tools everyone shares, and who has each one.
export default async function CompanyToolsPage({ searchParams }: { searchParams: SearchParams }) {
  const { userId, manages } = await pageHub();
  const q = param(searchParams, "q");
  const office = param(searchParams, "office");
  const who = param(searchParams, "who");
  const removed = manages && who === "removed";

  const [tools, offices, people, prefix] = await Promise.all([
    prisma.tool.findMany({ where: { company: true, active: !removed }, include: { depot: true, holder: true } }),
    prisma.depot.findMany({ where: { type: "office" }, orderBy: { name: "asc" } }),
    activePeople(),
    getSetting("hub.companyToolPrefix"),
  ]);
  const numbers = removed ? await prisma.tool.findMany({ where: { company: true, active: true }, select: { number: true } }) : tools;

  // Someone who left can still have a tool, so they're offered while they do.
  const left = new Map(
    tools.flatMap((tool) => (tool.holder && !people.some((p) => p.id === tool.holderId) ? [[tool.holder.id, tool.holder.fullName]] : [])),
  );
  const filtered = tools.filter(
    (tool) =>
      (!office || tool.depotId === office) &&
      (!who || removed || (who === "free" ? !tool.holderId : who === "out" ? !!tool.holderId : tool.holderId === who)) &&
      matchesSearch(q, [tool.number, tool.description, tool.holder?.fullName]),
  );
  const sorted = sortRows(filtered, (tool) => tool.number, "asc");
  const shown = sorted.slice(0, rowsToShow(searchParams));
  const out = tools.filter((tool) => tool.holderId).length;

  return (
    <>
      <MyFigures userId={userId} />
      <p className="page-intro">
        Tools the company owns and who has each one.{" "}
        {removed ? "These were taken off the list." : `${out} of ${tools.length} signed out.`}
      </p>
      {manages && (
        <details className="add-panel hub-section">
          <summary className="btn">Add Tool</summary>
          <ToolForm
            action={addCompanyTool}
            next={nextNumber(numbers.map((tool) => tool.number), prefix)}
            places={offices}
            placeLabel="Office"
            people={people}
          />
        </details>
      )}
      <ListHeading title={isFiltered(searchParams, ["office", "who", "q"]) ? "Filtered tools" : "All tools"} count={filtered.length} />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search tools"
        filters={[
          {
            name: "office",
            label: "Office",
            value: office,
            options: [{ value: "", label: "All" }, ...offices.map((depot) => ({ value: depot.id, label: depot.name }))],
          },
          {
            name: "who",
            label: "Status",
            value: who,
            options: [
              { value: "", label: "All" },
              { value: "free", label: "Available" },
              { value: "out", label: "Signed out" },
              { value: userId, label: "With me" },
              ...[...people.filter((p) => p.id !== userId).map((p) => [p.id, p.fullName] as const), ...Array.from(left)].map(
                ([value, name]) => ({ value, label: `With ${name}` }),
              ),
              ...(manages ? [{ value: "removed", label: "Removed" }] : []),
            ],
          },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">{tools.length === 0 && !removed ? "No company tools listed yet." : "No tools match."}</p>
      ) : (
        <ul className="tool-list card">
          {shown.map((tool) => {
            const choices = left.has(tool.holderId ?? "") ? [...people, { id: tool.holderId!, fullName: tool.holder!.fullName }] : people;
            return (
              <li key={tool.id} className={tool.holderId === userId ? "is-mine" : undefined}>
                <span className="tool-number">{tool.number}</span>
                <span className="tool-what">
                  {tool.description}
                  <span className="meta">
                    {tool.depot.name} ·{" "}
                    {tool.holder
                      ? `With ${tool.holderId === userId ? "you" : tool.holder.fullName}${tool.heldSince ? ` since ${formatShortDate(tool.heldSince)}` : ""}`
                      : "Available"}
                  </span>
                </span>
                {removed ? (
                  <ActionButton action={putToolBack.bind(null, tool.id)} label="Put back" secondary />
                ) : (
                  <ToolHold
                    action={holdTool.bind(null, tool.id)}
                    toolName={`${tool.number} ${tool.description}`}
                    holderId={tool.holderId}
                    me={userId}
                    people={manages ? choices : null}
                  />
                )}
                {manages && !removed && (
                  <Link href={`/hub/tools/${tool.id}`} className="btn-text" aria-label={`Edit ${tool.description}`}>
                    Edit
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ShowMore path={PATH} params={searchParams} shown={shown.length} total={sorted.length} step={PAGE_SIZE} />
    </>
  );
}
