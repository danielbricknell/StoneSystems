import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ShowMore } from "@/components/ListParts";
import { pageHub } from "@/lib/hub";
import { PAGE_SIZE, param, rowsToShow, type SearchParams } from "@/lib/list-params";
import { isOpen, sortNeeds } from "@/lib/needs";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { askFor } from "../need-actions";
import { MyFigures } from "../Figures";
import { NeedItem, WITH_PEOPLE } from "../NeedItem";
import { NeedForm } from "./NeedForm";

const PATH = "/hub/needs";

// What you've asked for, and how far it is.
export default async function NeedsPage({ searchParams }: { searchParams: SearchParams }) {
  const { userId } = await pageHub();
  const status = param(searchParams, "status");
  const [needs, types] = await Promise.all([
    prisma.need.findMany({ where: { requestedById: userId }, include: WITH_PEOPLE }),
    getSetting("hub.needTypes"),
  ]);
  const filtered = needs.filter((need) => status === "all" || isOpen(need.status) === (status !== "closed"));
  const shown = sortNeeds(filtered).slice(0, rowsToShow(searchParams));

  return (
    <>
      <MyFigures userId={userId} />
      <NeedForm action={askFor} types={types} />
      <ListHeading title={status === "all" ? "All my requests" : status === "closed" ? "Done or declined" : "My open requests"} count={filtered.length} />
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
        ]}
      />
      {shown.length === 0 ? (
        <p className="empty">{status ? "Nothing here." : "You have nothing requested right now."}</p>
      ) : (
        <ul className="tool-list card">
          {shown.map((need) => (
            <NeedItem key={need.id} need={need} me={userId} />
          ))}
        </ul>
      )}
      <ShowMore path={PATH} params={searchParams} shown={shown.length} total={filtered.length} step={PAGE_SIZE} />
    </>
  );
}
