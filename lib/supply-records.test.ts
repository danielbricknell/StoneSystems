// Needs a throwaway database in TEST_DATABASE_URL (see job-billing.test.ts).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;
const it = (name: string, fn: () => Promise<void>) => test(name, { skip: !url }, fn);

async function load() {
  const [{ prisma }, supplies, needs] = await Promise.all([import("./prisma"), import("./supply-records"), import("./need-records")]);
  const role = await prisma.role.create({ data: { name: "Supplies", permissions: {} } });
  const office = await prisma.depot.create({ data: { name: "Supplies office" } });
  const person = (fullName: string) =>
    prisma.user.create({ data: { fullName, email: `${randomUUID()}@example.com`, roleId: role.id, depotId: office.id } });
  const [driver, other] = [await person("Driver"), await person("Other")];
  const truck = (assignedUserId: string | null = null) => prisma.depot.create({ data: { name: "Van", type: "vehicle", assignedUserId } });
  const on = (depotId: string) => prisma.truckSupply.findMany({ where: { depotId }, orderBy: { createdAt: "asc" } });
  const crew = (user: { id: string }) => ({ userId: user.id, manages: false });
  return { prisma, ...supplies, ...needs, office, driver, other, truck, on, crew, boss: { userId: other.id, manages: true } };
}
const some = (name: string, count = 0, alertBelow = 5) => ({ name, unit: null, count, alertBelow });

it("taps at the same moment all count, and it never goes below 0", async () => {
  const { addSupply, nudgeCount, setCount, truck, on, driver, crew } = await load();
  const van = await truck(driver.id);
  await addSupply([van.id], some("Anchors", 3));
  const id = (await on(van.id))[0]!.id;
  const taps = [1, 1, 1, -1, 1, 1, -1, 1];
  assert.deepEqual(await Promise.all(taps.map((by) => nudgeCount(id, by, crew(driver)))), taps.map(() => null));
  assert.equal((await on(van.id))[0]!.count, 7);
  assert.equal(await nudgeCount(id, -50, crew(driver)), null);
  assert.equal((await on(van.id))[0]!.count, 0);
  assert.equal(await setCount(id, 12, crew(driver)), null);
  assert.equal((await on(van.id))[0]!.count, 12);
});

it("crew can't count or restock someone else's truck", async () => {
  const { prisma, addSupply, nudgeCount, setCount, requestRestock, truck, on, driver, other, crew } = await load();
  const van = await truck(driver.id);
  await addSupply([van.id], some("Anchors", 3));
  const id = (await on(van.id))[0]!.id;
  assert.ok(await nudgeCount(id, 1, crew(other)));
  assert.ok(await setCount(id, 9, crew(other)));
  assert.ok((await requestRestock(van.id, crew(other))).problem);
  assert.equal((await on(van.id))[0]!.count, 3);
  assert.equal(await prisma.need.count({ where: { depotId: van.id } }), 0);
});

it("a supply is on a truck once, however it's typed, and links to its item", async () => {
  const { prisma, addSupply, copySupply, changeSupply, truck, on } = await load();
  const name = `Cable ${randomUUID()}`;
  const item = await prisma.inventoryItem.create({ data: { name, qboItemType: "Inventory" } });
  const service = await prisma.inventoryItem.create({ data: { name: `Labor ${randomUUID()}`, qboItemType: "Service" } });
  const [a, b] = [await truck(), await truck()];

  assert.equal((await addSupply([a.id], some(name.toUpperCase()))).problem, null);
  const [supply] = await on(a.id);
  assert.equal(supply!.itemId, item.id);
  assert.equal(supply!.name, name);
  assert.match((await addSupply([a.id], some(` ${name.toLowerCase()} `))).problem!, /already on/);

  await addSupply([a.id], some("Zip ties"));
  await addSupply([a.id], some(service.name));
  const [, typed, labor] = await on(a.id);
  assert.equal(labor!.itemId, null); // a service isn't something to carry
  assert.match((await changeSupply(typed!.id, { name, unit: null, alertBelow: 1 }))!, /already on/);
  assert.equal(await changeSupply(typed!.id, { name: "ZIP TIES", unit: "bags", alertBelow: 1 }), null);

  assert.deepEqual(await copySupply(supply!.id, [a.id, b.id], 4), { problem: null, added: 1, skipped: 1 });
  const [copy] = await on(b.id);
  assert.deepEqual([copy!.itemId, copy!.count, copy!.alertBelow], [item.id, 4, 5]);
  assert.match((await copySupply(supply!.id, [b.id], 4)).problem!, /already on/);
});

it("adding to all trucks leaves out offices and trucks that have it", async () => {
  const { prisma, addSupply, truck, on, office } = await load();
  const van = await truck();
  await truck();
  const name = `Tape ${randomUUID()}`;
  await addSupply([van.id], some(name, 2));
  const trucks = await prisma.depot.count({ where: { type: "vehicle" } });
  assert.deepEqual(await addSupply("all", some(name, 9)), { problem: null, added: trucks - 1, skipped: 1 });
  assert.equal((await on(van.id))[0]!.count, 2);
  assert.equal((await on(office.id)).length, 0);
  assert.match((await addSupply([office.id], some("Glue"))).problem!, /truck/);
});

it("restocking is asked for once per supply, also by a new driver, until it's closed", async () => {
  const { prisma, addSupply, requestRestock, setNeedStatus, removeSupply, truck, on, driver, other, crew } = await load();
  const van = await truck(driver.id);
  await addSupply([van.id], some("Anchors", 2));
  await addSupply([van.id], some("Screws", 0));
  await addSupply([van.id], some("Tape", 9));
  const both = await Promise.all([requestRestock(van.id, crew(driver)), requestRestock(van.id, crew(driver))]);
  assert.deepEqual(both.map((r) => r.asked.length).sort(), [0, 2]);
  const asked = () => prisma.need.findMany({ where: { depotId: van.id }, orderBy: { what: "asc" } });
  const [anchors, screws] = await asked();
  assert.deepEqual([anchors!.quantity, anchors!.urgency, anchors!.requestedById], [3, "week", driver.id]);
  assert.deepEqual([screws!.quantity, screws!.urgency], [5, "urgent"]);

  await prisma.depot.update({ where: { id: van.id }, data: { assignedUserId: other.id } });
  assert.equal((await requestRestock(van.id, crew(other))).asked.length, 0);

  assert.equal(await setNeedStatus(anchors!.id, "done", other.id), null);
  assert.equal((await requestRestock(van.id, crew(other))).asked.length, 1);
  assert.match((await setNeedStatus(anchors!.id, "ordered", other.id))!, /asked for again/);

  await removeSupply((await on(van.id))[0]!.id);
  assert.equal((await asked()).length, 3); // what was asked for stays
});

it("deleting all inventory leaves the names on the trucks", async () => {
  const { prisma, addSupply, keepSupplyNames, truck, on } = await load();
  const item = await prisma.inventoryItem.create({ data: { name: `Pipe ${randomUUID()}` } });
  const van = await truck();
  await addSupply([van.id], some(item.name, 4));
  const renamed = `Conduit ${randomUUID()}`;
  await prisma.inventoryItem.update({ where: { id: item.id }, data: { name: renamed } });
  await prisma.$transaction(async (tx) => {
    await keepSupplyNames(tx);
    await tx.inventoryItem.deleteMany({ where: { id: item.id } });
  });
  const [supply] = await on(van.id);
  assert.deepEqual([supply!.name, supply!.itemId, supply!.count], [renamed, null, 4]);
});

it("an item made inactive in QuickBooks keeps its plain name on the trucks", async () => {
  const { prisma, addSupply, changeSupply, keepSupplyNames, truck, on } = await load();
  const name = `Strap ${randomUUID()}`;
  const item = await prisma.inventoryItem.create({ data: { name } });
  const van = await truck();
  await addSupply([van.id], some(name));
  await prisma.inventoryItem.update({ where: { id: item.id }, data: { name: `${name} (deleted)`, active: false } });
  assert.match((await addSupply([van.id], some(name))).problem!, /already/);
  const id = (await on(van.id))[0]!.id;
  assert.equal(await changeSupply(id, { name, unit: "box", alertBelow: 2 }), null);
  assert.deepEqual((await on(van.id)).map((s) => [s.name, s.itemId]), [[name, item.id]]);
  await prisma.truckSupply.update({ where: { id }, data: { name: "Old" } });
  await prisma.$transaction((tx) => keepSupplyNames(tx));
  assert.equal((await on(van.id))[0]!.name, name);
});

it("marking a new one ordered from an old page doesn't undo what someone else did", async () => {
  const { prisma, addNeed, setNeedStatus, driver, other } = await load();
  await addNeed(driver.id, { what: "Saw", type: "Tool", quantity: null, urgency: "week", notes: null });
  const { id } = await prisma.need.findFirstOrThrow({ where: { requestedById: driver.id, what: "Saw" } });
  assert.equal(await setNeedStatus(id, "done", other.id), null);
  assert.match((await setNeedStatus(id, "ordered", other.id, "requested"))!, /already/);
  assert.equal((await prisma.need.findUniqueOrThrow({ where: { id } })).status, "done");
  assert.equal(await setNeedStatus(id, "ordered", other.id), null); // on purpose, in Team Needs
});

it("a need can be cancelled by its owner until someone acts on it", async () => {
  const { prisma, addNeed, cancelNeed, setNeedStatus, replyToNeed, driver, other } = await load();
  const ask = async (what: string) => {
    assert.ok("id" in (await addNeed(driver.id, { what, type: "Tool", quantity: 1, urgency: "week", notes: null })));
    return prisma.need.findFirstOrThrow({ where: { requestedById: driver.id, what } });
  };
  assert.match(((await addNeed(driver.id, { what: " ", type: "Tool", quantity: null, urgency: "week", notes: null })) as { problem: string }).problem, /what you need/);
  assert.match(((await addNeed(driver.id, { what: "X", type: "Nope", quantity: null, urgency: "week", notes: null })) as { problem: string }).problem, /type/);
  const [first, second] = [await ask("Drill"), await ask("Ladder")];
  await cancelNeed(first.id, other.id);
  assert.equal(await prisma.need.count({ where: { id: first.id } }), 1); // not theirs
  assert.equal(await cancelNeed(first.id, driver.id), null);
  assert.equal(await prisma.need.count({ where: { id: first.id } }), 0);

  assert.equal(await setNeedStatus(second.id, "ordered", other.id), null);
  assert.match((await cancelNeed(second.id, driver.id))!, /already/);
  assert.equal(await replyToNeed(second.id, "Friday", other.id), null);
  const need = await prisma.need.findUniqueOrThrow({ where: { id: second.id } });
  assert.deepEqual([need.statusById, need.repliedById, need.reply], [other.id, other.id, "Friday"]);
  assert.ok(need.statusAt);
});

it("a manager sees others' new needs until they've looked, but not one that came in meanwhile", async () => {
  const { prisma, addNeed, unseenNeeds, markNeedsSeen, driver, other } = await load();
  const ask = (userId: string, what: string) => addNeed(userId, { what, type: "Other", quantity: null, urgency: "whenever", notes: null });
  const mine = async () => (await unseenNeeds(other.id)).filter((n) => n.requestedById === driver.id || n.requestedById === other.id);
  await ask(driver.id, "First");
  await ask(other.id, "My own");
  const shown = await mine();
  assert.deepEqual(shown.map((n) => n.what), ["First"]);
  await new Promise((done) => setTimeout(done, 5));
  await ask(driver.id, "Meanwhile");
  await markNeedsSeen(other.id, shown[0]!.createdAt);
  assert.deepEqual((await mine()).map((n) => n.what), ["Meanwhile"]);
  await markNeedsSeen(other.id, new Date(0)); // an old page doesn't bring seen ones back
  assert.equal((await mine()).length, 1);
  assert.ok(await prisma.need.count());
});
