// Copies the old Employee Hub's data in (lib/old-hub.ts says what becomes
// what). Server-only. Only adds: nothing here is changed or removed, except
// that vehicles without a tool prefix get one.

import type { Prisma } from "@prisma/client";
import { SYSTEM_USER_EMAIL } from "./constants";
import { OPEN_STATUSES } from "./needs";
import { hasCheck, OFFICE_NAMES, officesIn, planCopy, readOldHub, SHARED, type Choices, type OldHub } from "./old-hub";
import { oneAtATime } from "./one-at-a-time";
import { getSetting } from "./settings";
import { CARRIED, SUPPLIES } from "./supply-records";
import { sameName } from "./supplies";
import { businessDateString } from "./time";

type Tx = Prisma.TransactionClient;
type Option = { id: string; name: string };
export type Line = { what: string; added: number; there: number; leftOut: number };
export type Report = {
  choices: Choices;
  people: { id: string; name: string; has: string; needsTruck: boolean }[];
  offices: { id: string; name: string }[];
  shared: number;
  options: { users: Option[]; trucks: Option[]; offices: Option[] };
  lines: Line[];
  notes: string[];
  copied: boolean;
};

const count = (n: number, one: string, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : "");

/** Fills in who and what is probably meant; someone always looks at it first. */
function suggest(old: OldHub, options: Report["options"], vehicles: { id: string; assignedUserId: string | null }[]): Choices {
  const people: Record<string, string> = {};
  const trucks: Record<string, string> = {};
  for (const { id, name } of old.people) {
    const user = options.users.find((u) => sameName(u.name.replace(/ \(inactive\)$/, ""), name));
    if (!user || Object.values(people).includes(user.id)) continue;
    people[id] = user.id;
    const truck = vehicles.find((v) => v.assignedUserId === user.id);
    if (truck) trucks[id] = truck.id;
  }
  const offices: Record<string, string> = {};
  for (const branch of officesIn(old)) {
    const office = options.offices.find((o) => branch && o.name.toLowerCase().includes(branch.toLowerCase()));
    if (office) offices[branch] = office.id;
  }
  return { people, trucks, offices };
}

const only = (chosen: Record<string, string>, options: Option[]) =>
  Object.fromEntries(Object.entries(chosen).filter(([, id]) => options.some((option) => option.id === id)));

/** What copying would do (`copy` false), or does. Null when it isn't the old hub's file. */
export async function copyOldHub(file: string, chosen: Choices | null, by: string, copy: boolean): Promise<Report | null> {
  const old = readOldHub(file);
  if (!old) return null;
  return oneAtATime(SUPPLIES, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tools'))`; // as in tool-records.ts
    return run(tx, old, chosen, by, copy);
  }, { timeout: 60_000, maxWait: 20_000 });
}

async function run(tx: Tx, old: OldHub, chosen: Choices | null, by: string, copy: boolean): Promise<Report> {
  const users = await tx.user.findMany({
    where: { email: { not: SYSTEM_USER_EMAIL } }, // also who left, for what they did
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, active: true },
  });
  const depots = await tx.depot.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, type: true, assignedUserId: true, toolPrefix: true } });
  const trucks = depots.filter((d) => d.type === "vehicle");
  const options = {
    users: users.map((u) => ({ id: u.id, name: u.active ? u.fullName : `${u.fullName} (inactive)` })),
    trucks: trucks.map(({ id, name }) => ({ id, name })),
    offices: depots.filter((d) => d.type === "office").map(({ id, name }) => ({ id, name })),
  };
  const choices = chosen
    ? { people: only(chosen.people, options.users), trucks: only(chosen.trucks, options.trucks), offices: only(chosen.offices, options.offices) }
    : suggest(old, options, trucks);

  const tools = await tx.tool.findMany({ select: { id: true, depotId: true, company: true, number: true, description: true, active: true } });
  const supplies = await tx.truckSupply.findMany({ select: { id: true, depotId: true, itemId: true, name: true } });
  const autoTasks = await tx.autoTask.findMany({ select: { id: true, title: true } });
  const copies = await tx.hubTask.findMany({ select: { id: true, userId: true, autoTaskId: true } });
  const needs = await tx.need.findMany({ select: { id: true, supplyId: true, status: true } });
  const plan = planCopy(
    old,
    choices,
    {
      trucks,
      tools,
      supplies,
      autoTasks,
      copies,
      items: await tx.inventoryItem.findMany({ where: CARRIED, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
      openRestocks: needs.filter((n) => n.supplyId && (OPEN_STATUSES as readonly string[]).includes(n.status)).map((n) => n.supplyId!),
      companyPrefix: await getSetting("hub.companyToolPrefix", tx),
    },
    by,
    businessDateString(),
  );

  /** What isn't here yet. */
  const fresh = <T extends { id: string }>(rows: T[], here: { id: string }[]) => {
    const ids = new Set(here.map((row) => row.id));
    return rows.filter((row) => !ids.has(row.id));
  };
  const add = {
    autoTasks: fresh(plan.autoTasks, autoTasks),
    tasks: fresh(plan.tasks, copies),
    checks: fresh(plan.checks, await tx.taskCheck.findMany({ select: { id: true } })),
    supplies: fresh(plan.supplies, supplies),
    tools: fresh(plan.tools, tools),
    needs: fresh(plan.needs, needs),
  };
  // A tool that's here already has its own history by now.
  const moves = plan.moves.filter((move) => add.tools.some((tool) => tool.id === move.toolId));

  if (copy) {
    for (const { depotId, toolPrefix } of plan.prefixes) await tx.depot.updateMany({ where: { id: depotId, toolPrefix: null }, data: { toolPrefix } });
    await tx.tool.createMany({ data: add.tools });
    await tx.toolMove.createMany({ data: moves });
    await tx.truckSupply.createMany({ data: add.supplies });
    await tx.autoTask.createMany({ data: add.autoTasks });
    await tx.hubTask.createMany({ data: add.tasks });
    await tx.taskCheck.createMany({ data: add.checks });
    await tx.need.createMany({ data: add.needs });
    // So nobody gets what was asked for in the old hub as new.
    if (add.needs.length > 0) {
      const upTo = new Date(Math.max(...add.needs.map((need) => need.createdAt.getTime())));
      await tx.user.updateMany({ where: { OR: [{ needsSeenAt: null }, { needsSeenAt: { lt: upTo } }] }, data: { needsSeenAt: upTo } });
    }
  }

  const inFile = {
    tasks: old.people.flatMap((p) => p.list.tasks),
    supplies: [...old.people.flatMap((p) => p.list.stock), ...old.shared],
    truckTools: old.people.flatMap((p) => p.list.tools),
    needs: old.people.flatMap((p) => p.list.requests),
  };
  // Left out: whoever or whatever it belongs to wasn't chosen.
  const without = (kind: "tasks" | "stock" | "tools" | "requests", chosenFor: Record<string, string>) =>
    old.people.filter((p) => !chosenFor[p.id]).reduce((sum, p) => sum + p.list[kind].length, 0);
  const line = (what: string, total: number, added: number, leftOut: number): Line => ({ what, added, leftOut, there: total - added - leftOut });
  const lines = [
    line("Tasks", inFile.tasks.length, add.tasks.length, without("tasks", choices.people)),
    line("Automatic tasks", old.autoTasks.length, add.autoTasks.length, 0),
    line("Truck supplies", inFile.supplies.length, add.supplies.length, without("stock", choices.trucks) + (choices.trucks[SHARED] ? 0 : old.shared.length)),
    line("Truck tools", inFile.truckTools.length, add.tools.filter((t) => !t.company).length, without("tools", choices.trucks)),
    line("Company tools", old.company.length, add.tools.filter((t) => t.company).length, old.company.filter((t) => !choices.offices[String(t.branch ?? "").trim()]).length),
    line("Requests", inFile.needs.length, add.needs.length, without("requests", choices.people)),
    line(
      "Last checks",
      inFile.tasks.filter(hasCheck).length,
      add.checks.length,
      old.people.filter((p) => !choices.people[p.id]).flatMap((p) => p.list.tasks.filter(hasCheck)).length,
    ),
  ];

  return {
    choices,
    people: old.people.map(({ id, name, onTeam, list }) => ({
      id,
      name: onTeam ? name : `${name} (not on the old team)`,
      has:
        [count(list.tasks.length, "task"), count(list.stock.length, "supply", "supplies"), count(list.tools.length, "tool"), count(list.requests.length, "request")]
          .filter(Boolean)
          .join(", ") || "Nothing of their own",
      needsTruck: list.stock.length + list.tools.length > 0,
    })),
    offices: officesIn(old).map((id) => ({ id, name: OFFICE_NAMES[id] ?? (id || "No office") })),
    shared: old.shared.length,
    options,
    lines,
    notes: plan.notes,
    copied: copy,
  };
}
