import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ConfirmButton";
import { isId } from "@/lib/form-data";
import { pageHubManager, truckHref } from "@/lib/hub";
import { prisma } from "@/lib/prisma";
import { sameName, supplyName } from "@/lib/supplies";
import { CARRIED } from "@/lib/supply-records";
import { copyToTrucks, saveSupply, takeOff } from "../../supply-actions";
import { CopySupply } from "../CopySupply";
import { ItemNames, SupplyForm } from "../SupplyForm";

// One supply on one truck, for managers: change it, copy it to other trucks, or take it off.
export default async function SupplyPage({ params }: { params: { id: string } }) {
  await pageHubManager();
  const supply = isId(params.id)
    ? await prisma.truckSupply.findUnique({
        where: { id: params.id },
        include: { item: { select: { name: true } }, depot: { include: { assignedUser: true } } },
      })
    : null;
  if (!supply) notFound();
  const name = supplyName(supply);
  const [others, items] = await Promise.all([
    prisma.depot.findMany({
      where: { type: "vehicle", id: { not: supply.depotId } },
      orderBy: { name: "asc" },
      include: { supplies: { include: { item: { select: { name: true } } } } },
    }),
    prisma.inventoryItem.findMany({ where: CARRIED, distinct: ["name"], orderBy: { name: "asc" }, select: { name: true } }),
  ]);
  const trucks = others.map((depot) => ({
    id: depot.id,
    name: depot.name,
    has: depot.supplies.some((s) => (supply.itemId && s.itemId === supply.itemId) || sameName(supplyName(s), name)),
  }));

  return (
    <div className="narrow">
      <Link href={truckHref("/hub/supplies", supply.depotId, supply.depot.assignedUser)} className="back-link" aria-label={`Back to Supplies in ${supply.depot.name}`}>
        ‹
      </Link>
      <h2>{name}</h2>
      <ItemNames names={items.map((item) => item.name)} />
      <SupplyForm action={saveSupply.bind(null, supply.id)} supply={{ name, unit: supply.unit }} alertBelow={supply.alertBelow} />
      {trucks.length > 0 && <CopySupply action={copyToTrucks.bind(null, supply.id)} count={supply.count} trucks={trucks} />}
      <ConfirmButton
        action={takeOff.bind(null, supply.id)}
        label="Remove Supply"
        confirmLabel="Remove"
        question={`Take ${name} and its count off ${supply.depot.name}?`}
      />
    </div>
  );
}
