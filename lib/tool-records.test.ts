// Needs a throwaway database in TEST_DATABASE_URL (see job-billing.test.ts).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;
const it = (name: string, fn: () => Promise<void>) => test(name, { skip: !url }, fn);

async function load() {
  const [{ prisma }, tools] = await Promise.all([import("./prisma"), import("./tool-records")]);
  const role = await prisma.role.create({ data: { name: "Tools", permissions: {} } });
  const office = await prisma.depot.create({ data: { name: "Tools office" } });
  const truck = (name: string) => prisma.depot.create({ data: { name, type: "vehicle" } });
  const person = (fullName: string, active = true) =>
    prisma.user.create({ data: { fullName, active, email: `${randomUUID()}@example.com`, roleId: role.id, depotId: office.id } });
  return { prisma, ...tools, office, truck, person };
}

it("tools added at the same time without a number each get their own", async () => {
  const { prisma, addTool, truck, person } = await load();
  const [van, by] = [await truck("Van"), await person("Adder")];
  const add = () => addTool({ depotId: van.id, company: false, number: null, description: "Drill", holderId: null, by: by.id });
  assert.deepEqual(await Promise.all(Array.from({ length: 10 }, add)), Array(10).fill(null));
  const numbers = (await prisma.tool.findMany({ where: { depotId: van.id } })).map((t) => t.number).sort();
  assert.deepEqual(numbers, ["001", "002", "003", "004", "005", "006", "007", "008", "009", "010"]);
});

it("a number is used once per truck, however it's typed", async () => {
  const { prisma, addTool, changeTool, setToolActive, truck, person } = await load();
  const [a, b, by] = [await truck("Van A"), await truck("Van B"), await person("Adder")];
  const add = (depotId: string, number: string) => addTool({ depotId, company: false, number, description: "Saw", holderId: null, by: by.id });
  assert.equal(await add(a.id, "007"), null);
  assert.match((await add(a.id, "7"))!, /007 is already/);
  assert.equal(await add(b.id, "7"), null);

  const [inA, inB] = await Promise.all([a, b].map((d) => prisma.tool.findFirstOrThrow({ where: { depotId: d.id } })));
  assert.match((await changeTool(inA!.id, { depotId: b.id, number: "7", description: "Saw" }))!, /already/);
  assert.equal(await changeTool(inA!.id, { depotId: a.id, number: "7", description: "Big saw" }), null); // its own number

  assert.equal(await setToolActive(inB!.id, false), null);
  assert.equal(await changeTool(inA!.id, { depotId: b.id, number: "7", description: "Big saw" }), null);
  assert.match((await setToolActive(inB!.id, true))!, /already/);
});

it("when two people sign a tool out at once, one gets it and the other is told who", async () => {
  const { prisma, addTool, moveTool, setToolActive, office, person } = await load();
  const [ann, bob, gone] = [await person("Ann"), await person("Bob"), await person("Gone", false)];
  assert.equal(await addTool({ depotId: office.id, company: true, number: `T-${Date.now()}`, description: "Splicer", holderId: null, by: ann.id }), null);
  const { id } = await prisma.tool.findFirstOrThrow({ where: { depotId: office.id } });
  const crew = (userId: string) => ({ userId, manages: false });

  const answers = await Promise.all([moveTool(id, ann.id, crew(ann.id)), moveTool(id, bob.id, crew(bob.id))]);
  const held = await prisma.tool.findUniqueOrThrow({ where: { id }, include: { holder: true } });
  assert.equal(answers.filter((a) => a === null).length, 1);
  assert.match(answers.find((a) => a !== null)!, new RegExp(held.holder!.fullName));
  assert.ok(held.heldSince);
  assert.equal(await prisma.toolMove.count({ where: { toolId: id } }), 1);

  const other = held.holderId === ann.id ? bob : ann;
  assert.match((await moveTool(id, null, crew(other.id)))!, /isn't signed out to you/);
  assert.match((await moveTool(id, gone.id, { userId: ann.id, manages: true }))!, /active/);
  assert.equal(await moveTool(id, other.id, { userId: ann.id, manages: true }), null);
  assert.equal(await moveTool(id, other.id, { userId: ann.id, manages: true }), null); // again: no new line
  // A manager whose page still shows it as available, or with someone else.
  const stale = (from: string | null) => moveTool(id, held.holderId, { userId: ann.id, manages: true, from });
  assert.match((await stale(null))!, new RegExp(`${other.fullName} has just`));
  assert.equal(await moveTool(id, null, { ...crew(other.id), from: other.id }), null);
  assert.match((await stale(other.id))!, /signed back in/);
  assert.deepEqual((await prisma.tool.findUniqueOrThrow({ where: { id } })).heldSince, null);

  assert.equal(await setToolActive(id, false), null);
  assert.match((await moveTool(id, ann.id, crew(ann.id)))!, /no longer/);
  const history = await prisma.toolMove.findMany({ where: { toolId: id }, orderBy: { movedAt: "asc" } });
  assert.deepEqual(history.map((m) => m.holderId), [held.holderId, other.id, null]);
});

it("company tools stay with offices and truck tools with vehicles", async () => {
  const { prisma, addTool, changeTool, moveTool, office, truck, person } = await load();
  const [van, by] = [await truck("Van"), await person("Adder")];
  const number = `V-${Date.now()}`;
  const tool = { description: "Ladder", holderId: null, by: by.id };
  assert.match((await addTool({ ...tool, depotId: van.id, company: true, number }))!, /office/);
  assert.match((await addTool({ ...tool, depotId: office.id, company: false, number }))!, /vehicle/);
  assert.equal(await addTool({ ...tool, depotId: van.id, company: false, number }), null);
  const { id } = await prisma.tool.findFirstOrThrow({ where: { depotId: van.id } });
  assert.match((await changeTool(id, { depotId: office.id, number, description: "Ladder" }))!, /vehicle/);
  assert.match((await moveTool(id, by.id, { userId: by.id, manages: true }))!, /no longer/);
  assert.match((await changeTool(id, { depotId: van.id, number: " ", description: "Ladder" }))!, /number/);
  assert.match((await changeTool(id, { depotId: van.id, number, description: " " }))!, /description/);
});

it("a company tool added as signed out has that in its history", async () => {
  const { prisma, addTool, office, person } = await load();
  const by = await person("Adder");
  assert.equal(await addTool({ depotId: office.id, company: true, number: null, description: "Lift", holderId: by.id, by: by.id }), null);
  const tool = await prisma.tool.findFirstOrThrow({ where: { depotId: office.id }, include: { moves: true } });
  assert.match(tool.number, /^C-\d{3,}$/);
  assert.equal(tool.holderId, by.id);
  assert.deepEqual(tool.moves.map((m) => m.holderId), [by.id]);
});
