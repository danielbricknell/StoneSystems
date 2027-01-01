// The last tests need a throwaway database in TEST_DATABASE_URL (see job-billing.test.ts).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { idFor, planCopy, readOldHub, type Choices, type Here } from "./old-hub";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;
const it = (name: string, fn: () => Promise<void>) => test(name, { skip: !url }, fn);

const T = Date.UTC(2026, 11, 16, 15);
const BOSS = "old-boss", CREW = "old-crew", LEFT = "old-left";
const prefixFor = (key: string) => (key ? key.trim().slice(0, 5).toUpperCase() : "CC");
const file = (key = "") => ({
  format: "old-employee-hub",
  names: { [BOSS]: `Bea Boss${key}`, [CREW]: `Cody Crew${key}` },
  people: [{ id: BOSS, label: "", admin: true }, { id: CREW, label: "Cody", initials: prefixFor(key) }],
  shared: [],
  autoTasks: [
    { id: `veh${key}`, title: `Vehicle check${key}`, freq: "monthly", day: 1, notes: "", checklist: ["Oil", "Tires"], by: BOSS },
    { id: `tool${key}`, title: `Tool check${key}`, freq: "monthly", day: 1, source: "tools", checklist: [], by: BOSS },
  ],
  company: [
    { id: `c1${key}`, num: "C-1", desc: `Ladder${key}`, branch: "raleigh", holder: "", history: [{ who: LEFT, at: T, by: BOSS }] },
    { id: `c2${key}`, num: "C-002", desc: `Saw${key}`, branch: "charlotte", holder: "", history: [], created: T },
  ],
  // Signed out after it was added, so the tool itself doesn't say so.
  checkouts: [{ id: `c2${key}`, holder: CREW, since: "2026-12-16", history: [{ who: CREW, at: T + 2, by: BOSS }, { who: "", at: T + 1, by: BOSS }, { who: CREW, at: T, by: BOSS }] }],
  lists: {
    [CREW]: {
      tools: [{ id: `t1${key}`, num: "1", desc: "Drill" }, { id: `t2${key}`, num: "001", desc: "Driver" }],
      stock: [{ id: `s1${key}`, name: "Zip ties", qty: 2, min: 5, unit: "Packs", created: T }],
      tasks: [
        { id: `tpl_tool${key}`, tpl: `tool${key}`, title: "x", freq: "monthly", due: "2026-12-16", day: 1, by: BOSS, checklist: [{ tool: `t1${key}`, text: "001 Drill", done: true }, { tool: `t2${key}`, text: "001 Driver", done: false }] },
        { id: `own${key}`, title: "Wash", freq: "weekly", due: "2026-12-18", by: BOSS, notes: "Inside too", checklist: [{ text: "Mats", done: true }, { text: "Glass", done: false }], checkNotes: "Torn mat", lastDone: "2026-12-11", doneBy: CREW, lastCheck: { date: "2026-12-11", done: 1, total: 2, missed: ["Glass"], notes: "Dusty", by: CREW } },
        { id: `once${key}`, title: "Form", freq: "once", due: "2026-12-10", done: true, doneOn: "2026-12-09", doneBy: CREW },
      ],
      requests: [
        { id: `r1${key}`, item: "Zip ties (restock)", type: "supplies", qty: 3, urgency: "week", status: "ordered", statusBy: BOSS, statusAt: T, restock: `s1${key}`, created: T, reply: "Friday", replyBy: BOSS },
        { id: `r2${key}`, item: "Zip ties (restock)", type: "supplies", qty: 3, urgency: "normal", status: "requested", restock: `s1${key}`, created: T },
        { id: `r3${key}`, item: "Gloves", type: "other", qty: null, urgency: "urgent", status: "declined", created: T },
      ],
    },
    [LEFT]: { tasks: [{ id: `gone${key}`, title: "Old one", freq: "once", due: "2026-12-01" }] },
  },
});

const HERE: Here = {
  trucks: [{ id: "van", name: "Van 1", toolPrefix: null }],
  tools: [], supplies: [], autoTasks: [], copies: [], openRestocks: [], companyPrefix: "C-",
  items: [{ id: "item", name: "Zip Ties" }],
};
const CHOICES = { people: { [BOSS]: "boss", [CREW]: "crew" }, trucks: { [CREW]: "van" }, offices: { raleigh: "ral", charlotte: "clt" } };
const plan = (here: Partial<Here> = {}, choices: Choices = CHOICES) => planCopy(readOldHub(JSON.stringify(file()))!, choices, { ...HERE, ...here }, "admin", "2027-01-01");

test("only the old hub's file is read", () => {
  for (const wrong of ["", "{}", "[]", "null", '{"format":"stonesystems-backup"}']) assert.equal(readOldHub(wrong), null);
  const old = readOldHub('{"format":"old-employee-hub","people":[{"id":"a"},{"no":1},null],"lists":{"a":{"tasks":"x"}}}')!;
  assert.deepEqual([old.people.length, old.people[0]!.list.tasks, old.company], [1, [], []]);
});

test("tools keep their number, who has them and since when", () => {
  const { tools, moves, prefixes, notes } = plan();
  const of = (id: string) => tools.find((t) => t.id === idFor("tool", id.startsWith("c") ? "company" : CREW, id))!;
  assert.deepEqual([of("t1").number, of("t2").number, of("c1").number], ["001", "002", "C-001"]);
  assert.ok(notes.some((n) => /Driver .* gets number 002, because 001 is used for Drill/.test(n)));
  assert.deepEqual([of("c2").holderId, of("c2").heldSince?.getTime(), of("c2").depotId], ["crew", T + 2, "clt"]);
  assert.equal(of("c1").holderId, null);
  assert.deepEqual(moves.map((m) => m.holderId), ["crew", null, "crew"]); // not the one by someone left out
  assert.deepEqual(prefixes, [{ depotId: "van", toolPrefix: "CC" }]);
});

test("a number that's taken changes only that tool's", () => {
  const { tools } = plan({ tools: [{ id: "x", depotId: "van", company: false, number: "001", description: "Other", active: true }, { id: "y", depotId: "ral", company: true, number: "C-001", description: "Other", active: true }] });
  const of = (id: string) => tools.find((t) => t.id === idFor("tool", id.startsWith("c") ? "company" : CREW, id))!.number;
  assert.deepEqual([of("t1"), of("t2"), of("c1"), of("c2")], ["002", "003", "C-003", "C-002"]);
});

test("tasks keep their due date, ticks and last check", () => {
  const { tasks, checks, autoTasks } = plan();
  const of = (id: string) => tasks.find((t) => t.id === idFor("task", CREW, id))!;
  assert.equal(tasks.length, 3);
  const tool = of("tpl_tool");
  assert.deepEqual([tool.autoTaskId, tool.dueOn, tool.day, tool.ticked], [idFor("auto", "tool"), "2026-12-16", 1, [idFor("tool", CREW, "t1")]]);
  const own = of("own");
  assert.deepEqual([own.repeats, own.day, own.ticked, own.problems, own.setById, own.lastDoneById], ["weekly", 18, ["Mats"], "Torn mat", "boss", "crew"]);
  const once = of("once");
  assert.deepEqual([once.done, once.setById, once.lastDoneAt?.toISOString()], [true, "crew", "2026-12-09T17:00:00.000Z"]);
  assert.deepEqual(checks.map((c) => [c.title, c.total, c.missed, c.problems, c.truck]), [["Wash", 2, ["Glass"], "Dusty", "Van 1"]]);
  assert.deepEqual(autoTasks.map((a) => [a.truckTools, a.needsTruck, a.checklist.length]), [[false, false, 2], [true, true, 0]]);
});

test("supplies match Products & Services; requests keep their status, and one is open per supply", () => {
  const { supplies, needs } = plan();
  assert.deepEqual(supplies.map((s) => [s.itemId, s.name, s.count, s.alertBelow, s.unit]), [["item", "Zip Ties", 2, 5, "Packs"]]);
  assert.deepEqual(
    needs.map((n) => [n.what, n.type, n.urgency, n.status, n.supplyId === supplies[0]!.id, n.reply, n.repliedById]),
    [
      ["Zip ties", null, "week", "ordered", true, "Friday", "boss"],
      ["Zip ties", null, "whenever", "requested", false, null, null],
      ["Gloves", "Other", "urgent", "declined", false, null, null],
    ],
  );
});

test("what's here already is used, not doubled", () => {
  const result = plan({
    autoTasks: [{ id: "auto", title: "tool check" }],
    copies: [{ id: "copy", userId: "crew", autoTaskId: "auto" }],
    supplies: [{ id: "have", depotId: "van", itemId: null, name: "zip ties" }],
    tools: [{ id: "ladder", depotId: "ral", company: true, number: "C-001", description: "ladder", active: true }],
  });
  assert.deepEqual([result.autoTasks.length, result.tasks.length, result.supplies.length, result.tools.length], [1, 2, 0, 3]);
  assert.equal(result.needs[0]!.supplyId, "have");
  assert.equal(result.notes.length, 5);
});

test("a tool listed in two trucks comes into both; two that share a number both come in", () => {
  const raw = file() as unknown as { lists: Record<string, { tools?: object[] }> };
  const again = { id: "t1", num: "9", desc: "Drill" };
  raw.lists[BOSS] = { tools: [again, { id: "t8", num: "9", desc: "Drill" }] };
  const choices = { ...CHOICES, trucks: { [CREW]: "van", [BOSS]: "van2" } };
  const here = { ...HERE, trucks: [...HERE.trucks, { id: "van2", name: "Van 2", toolPrefix: null }] };
  const { tools, notes } = planCopy(readOldHub(JSON.stringify(raw))!, choices, here, "admin", "2027-01-01");
  assert.equal(new Set(tools.map((t) => t.id)).size, tools.length);
  assert.deepEqual(tools.filter((t) => t.depotId === "van2").map((t) => t.number), ["009", "010"]);
  assert.ok(notes.some((n) => n.includes("in two trucks")));
});

test("the last check is kept when their copy of the automatic task was made here already", () => {
  const raw = file() as unknown as { lists: Record<string, { tasks: { lastCheck?: object }[] }> };
  raw.lists[CREW]!.tasks[0]!.lastCheck = { date: "2026-12-01", total: 2, missed: [], by: LEFT };
  const here = { ...HERE, autoTasks: [{ id: "auto", title: "Tool check" }], copies: [{ id: "copy", userId: "crew", autoTaskId: "auto" }] };
  const { checks, notes } = planCopy(readOldHub(JSON.stringify(raw))!, CHOICES, here, "admin", "2027-01-01");
  assert.deepEqual([checks[0]!.taskId, checks[0]!.userId, checks[0]!.doneById], ["copy", "crew", "admin"]);
  assert.ok(notes.some((n) => n.endsWith("gets your name (1)."))); // by someone left out
});

test("everyone mentioned can be matched, and what's lost is said", () => {
  assert.deepEqual(readOldHub(JSON.stringify(file()))!.people.map((p) => p.id), [BOSS, CREW, LEFT]);
  assert.ok(plan().notes.some((n) => n.endsWith("aren't copied (1).")));
});

test("whoever is left out brings nothing", () => {
  const { tasks, tools, supplies, needs } = plan({}, { people: {}, trucks: {}, offices: {} });
  assert.deepEqual([tasks.length, tools.length, supplies.length, needs.length], [0, 0, 0, 0]);
});

it("looking changes nothing; copying twice adds nothing twice, and keeps what changed since", async () => {
  const [{ prisma }, { copyOldHub }] = await Promise.all([import("./prisma"), import("./old-hub-copy")]);
  const key = ` ${randomUUID().slice(0, 8)}`;
  const json = JSON.stringify(file(key));
  const role = await prisma.role.create({ data: { name: "Admin", permissions: {} } });
  const office = await prisma.depot.create({ data: { name: `Raleigh${key}` } });
  const user = (fullName: string) => prisma.user.create({ data: { fullName, email: `${randomUUID()}@example.com`, roleId: role.id, depotId: office.id } });
  const [boss, crew] = [await user(`Bea Boss${key}`), await user(`Cody Crew${key}`)];
  const van = await prisma.depot.create({ data: { name: `Van${key}`, type: "vehicle", assignedUserId: crew.id } });
  const counts = () => Promise.all([prisma.tool.count(), prisma.toolMove.count(), prisma.truckSupply.count(), prisma.autoTask.count(), prisma.hubTask.count(), prisma.taskCheck.count(), prisma.need.count()]);

  assert.equal(await copyOldHub("{}", null, boss.id, false), null);
  const before = await counts();
  const look = (await copyOldHub(json, null, boss.id, false))!;
  assert.deepEqual(await counts(), before);
  assert.deepEqual([look.choices.people, look.choices.trucks], [{ [BOSS]: boss.id, [CREW]: crew.id }, { [CREW]: van.id }]);
  assert.equal(look.lines.find((l) => l.what === "Tasks")!.leftOut, 1);

  const choices = { ...look.choices, offices: { raleigh: office.id, charlotte: office.id } };
  const done = (await copyOldHub(json, choices, boss.id, true))!;
  const after = await counts();
  assert.deepEqual(after.map((n, i) => n - before[i]!), [4, 3, 1, 2, 3, 1, 3]);
  assert.deepEqual(done.lines.map((l) => l.added), [3, 2, 1, 2, 2, 3, 1]);

  const supply = await prisma.truckSupply.findUniqueOrThrow({ where: { id: idFor("supply", CREW, `s1${key}`) } });
  await prisma.truckSupply.update({ where: { id: supply.id }, data: { count: 40 } });
  const again = (await copyOldHub(json, choices, boss.id, true))!;
  assert.deepEqual(await counts(), after);
  assert.equal(again.lines.reduce((sum, l) => sum + l.added, 0), 0);
  assert.equal((await prisma.truckSupply.findUniqueOrThrow({ where: { id: supply.id } })).count, 40);
  assert.equal((await prisma.depot.findUniqueOrThrow({ where: { id: van.id } })).toolPrefix, prefixFor(key));
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: boss.id } })).needsSeenAt?.getTime(), T);
});
