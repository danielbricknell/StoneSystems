import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ShowMore, isFiltered } from "@/components/ListParts";
import { activePeople, pageHubManager } from "@/lib/hub";
import { PAGE_SIZE, param, rowsToShow, type SearchParams } from "@/lib/list-params";
import { isOpen, sortNeeds } from "@/lib/needs";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { MyFigures } from "../Figures";
import { NeedItem, WITH_PEOPLE } from "../NeedItem";

const PATH = "/hub/team-needs";
const RESTOCK = "(restock)"; // not a type from Settings

// Everything the team has asked for, for managers.
export default async function TeamNeedsPage({ searchParams }: { searchParams: SearchParams }) {
  const { userId } = await pageHubManager();
  const status = param(searchParams, "status");
  const person = param(searchParams, "person");
  const type = param(searchParams, "type");
  const [needs, people, types] = await Promise.all([
    prisma.need.findMany({ include: WITH_PEOPLE }),
    activePeople(),
    getSetting("hub.needTypes"),
  ]);

  // People who left and types taken out of Settings, as long as there's something of theirs.
  const names = new Map(needs.map((need) => [need.requestedById, need.requestedBy.fullName]));
  for (const { id, fullName } of people) names.set(id, fullName);
  const allTypes = Array.from(new Set([...types, ...needs.flatMap((need) => need.type ?? [])]));

  const filtered = needs.filter(
    (need) =>
      (status === "all" || isOpen(need.status) === (status !== "closed")) &&
      (!person || need.requestedById === person) &&
      (!type || (type === RESTOCK ? need.restock : need.type === type)),
  );
  const shown = sortNeeds(filtered).slice(0, rowsToShow(searchParams));

  return (
    <>
      <MyFigures userId={userId} />
      <ListHeading title={isFiltered(searchParams, ["status", "person", "type"]) ? "Filtered requests" : "Open requests"} count={filtered.length} />
      <ListFilters
        action={PATH}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status === "all" || status === "closed" ? status : "",
            options: [
              { value: "", label: "Open" },
              { value: "closed", label: "Done or declined" },
              { value: "all", label: "All" },
            ],
          },
          {
            name: "person",
            label: "Person",
            value: person,
            options: [
              { value: "", label: "Everyone" },
              ...Array.from(names, ([value, label]) => ({ value, label: value === userId ? "Me" : label })).sort((a, b) => a.label.localeCompare(b.label)),
            ],
          },
          {
            name: "type",
            label: "Type",
            value: type,
            options: [{ value: "", label: "All" }, ...allTypes.map((name) => ({ value: name, label: name })), { value: RESTOCK, label: "Truck restock" }],
          },
        ]}
      />
      {shown.length === 0 ? (
        <p className="empty">{isFiltered(searchParams, ["status", "person", "type"]) ? "No requests match." : "No open requests right now."}</p>
      ) : (
        <ul className="tool-list card">
          {shown.map((need) => (
            <NeedItem key={need.id} need={need} me={userId} team />
          ))}
        </ul>
      )}
      <ShowMore path={PATH} params={searchParams} shown={shown.length} total={filtered.length} step={PAGE_SIZE} />
    </>
  );
}
