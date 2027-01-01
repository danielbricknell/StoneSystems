import { ListFilters } from "@/components/ListFilters";
import { pageHub, whoseTrucks } from "@/lib/hub";
import { matchesSearch, param, sortRows, type SearchParams } from "@/lib/list-params";
import { OPEN_STATUSES } from "@/lib/needs";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { isLow, supplyName } from "@/lib/supplies";
import { CARRIED } from "@/lib/supply-records";
import { ActionButton } from "../ActionButton";
import { Figures } from "../Figures";
import { NoTruck } from "../NoTruck";
import { addSupplies, restock } from "../supply-actions";
import { ItemNames, SupplyForm } from "./SupplyForm";
import { SupplyList } from "./SupplyList";

// What someone's truck carries and how many. Counting here never changes the
// stock in Inventory or QuickBooks.
export default async function SuppliesPage({ searchParams }: { searchParams: SearchParams }) {
  const hub = await pageHub();
  const { manages } = hub;
  const q = param(searchParams, "q");
  const { person, personId, trucks: where, filters } = await whoseTrucks(hub, param(searchParams, "show"));
  const [trucks, items, alertBelow] = await Promise.all([
    prisma.depot.findMany({
      where,
      orderBy: { name: "asc" },
      include: {
        supplies: {
          include: { item: { select: { name: true } }, needs: { where: { status: { in: [...OPEN_STATUSES] } }, select: { id: true } } },
        },
      },
    }),
    manages ? prisma.inventoryItem.findMany({ where: CARRIED, distinct: ["name"], orderBy: { name: "asc" }, select: { name: true } }) : [],
    getSetting("hub.supplyAlertBelow"),
  ]);

  return (
    <>
      <Figures personId={personId} trucks={where} show={filters[0]?.value} />
      <ListFilters action="/hub/supplies" q={q} searchLabel="Search supplies" filters={filters} />
      {manages && trucks.length > 0 && <ItemNames names={items.map((item) => item.name)} />}
      {trucks.length === 0 && <NoTruck person={person} access={hub.access} />}
      {trucks.map((depot) => {
        const supplies = sortRows(
          depot.supplies.map((supply) => ({
            id: supply.id,
            name: supplyName(supply),
            unit: supply.unit,
            count: supply.count,
            alertBelow: supply.alertBelow,
            asked: supply.needs.length > 0,
          })),
          (supply) => supply.name,
          "asc",
        );
        const low = supplies.filter(isLow);
        const shown = [...low, ...supplies.filter((supply) => !isLow(supply))].filter((supply) => matchesSearch(q, [supply.name]));
        return (
          <section key={depot.id} className="hub-section">
            <div className="supply-head">
              <h2 className="list-heading">
                Supplies in {depot.name} <span className="meta">({supplies.length})</span>{" "}
                {low.length > 0 && <span className="badge badge-danger">{low.length} low</span>}
              </h2>
              {low.length > 0 &&
                (low.every((supply) => supply.asked) ? (
                  <span className="meta">Restocking requested</span>
                ) : (
                  <ActionButton action={restock.bind(null, depot.id)} label="Request restocking" />
                ))}
            </div>
            {shown.length === 0 ? (
              <p className="empty">{supplies.length === 0 ? "No supplies listed for this truck yet." : "No supplies match."}</p>
            ) : (
              <SupplyList supplies={shown} manages={manages} />
            )}
            {manages && (
              <details className="add-panel">
                <summary className="btn btn-secondary">Add Supply</summary>
                <SupplyForm action={addSupplies.bind(null, depot.id)} alertBelow={alertBelow} />
              </details>
            )}
          </section>
        );
      })}
    </>
  );
}
