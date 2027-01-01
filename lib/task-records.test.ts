// Needs a throwaway database in TEST_DATABASE_URL (see job-billing.test.ts).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PRESETS } from "./permission-rules";
import type { TaskInput } from "./tasks";
import { addCalendarDays, businessDateString } from "./time";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url;
const it = (name: string, fn: () => Promise<void>) => test(name, { skip: !url }, fn);

const today = businessDateString();
const inDays = (days: number) => addCalendarDays(today, days);
const some = (title: string, more: Partial<TaskInput> = {}): TaskInput => ({ title, instructions: null, repeats: "never", dueOn: today, checklist: [], ...more });

async function load() {
  const [{ prisma }, records] = await Promise.all([import("./prisma"), import("./task-records")]);
  await prisma.autoTask.deleteMany(); // another test's would go to everyone here too
  const role = await prisma.role.create({ data: { name: "Tasks", permissions: {} } });
  const office = await prisma.depot.create({ data: { name: "Tasks office" } });
  const person = async (fullName: string, active = true) => {
    const user = await prisma.user.create({ data: { fullName, active, email: `${randomUUID()}@example.com`, roleId: role.id, depotId: office.id, permissions: PRESETS.fieldCrew } });
    return { ...user, who: { userId: user.id, manages: false } };
  };
  const [crew, other, manager] = [await person("Crew"), await person("Other"), await person("Manager")];
  const boss = { userId: manager.id, manages: true };
  const list = (user: { id: string }) => records.tasksOf([user.id]);
  const only = async (user: { id: string }) => (await list(user))[0]!;
  const truck = (assignedUserId: string | null, name = "Van", tools: string[] = []) =>
    prisma.depot.create({
      data: { name, type: "vehicle", assignedUserId, tools: { create: tools.map((description, i) => ({ number: `00${i + 1}`, description })) } },
      include: { tools: true },
    });
  return { prisma, ...records, person, crew, other, manager, boss, list, only, truck };
}

it("two ticks at once move a weekly task one week, and undo puts it back", async () => {
  const { addTask, finishTask, undoTask, lastTicked, crew, other, only } = await load();
  await addTask(some("Wash", { repeats: "weekly" }), crew.id, crew.who);
  const task = await only(crew);
  const both = await Promise.all([finishTask(task.id, today, crew.who), finishTask(task.id, today, crew.who)]);
  assert.equal(both.filter((problem) => problem === null).length, 1);
  assert.equal((await only(crew)).dueOn, inDays(7));
  assert.equal((await lastTicked(crew.who))?.id, task.id);
  assert.ok(await undoTask(task.id, other.who));
  assert.equal(await undoTask(task.id, crew.who), null);
  const back = await only(crew);
  assert.deepEqual([back.dueOn, back.done, back.lastDoneAt], [today, false, null]);
  assert.equal(await lastTicked(crew.who), null);
  assert.ok(await undoTask(task.id, crew.who)); // only once
});

it("undo is only possible for a short while", async () => {
  const { prisma, addTask, finishTask, undoTask, lastTicked, crew, only } = await load();
  await addTask(some("Wash"), crew.id, crew.who);
  const { id } = await only(crew);
  await finishTask(id, today, crew.who);
  await prisma.hubTask.update({ where: { id }, data: { lastDoneAt: new Date(Date.now() - 11 * 60_000) } });
  assert.equal(await lastTicked(crew.who), null);
  assert.match((await undoTask(id, crew.who))!, /too late/);
});

it("crew can't touch someone else's task, or change one a manager set", async () => {
  const { addTask, changeTask, deleteTask, finishTask, saveTicks, reopenTask, undoTask, getTask, crew, other, boss, only } = await load();
  assert.ok((await addTask(some("For them"), other.id, crew.who)).problem);
  assert.ok((await addTask(some("For all"), "everyone", crew.who)).problem);
  await addTask(some("Own", { repeats: "weekly" }), crew.id, crew.who);
  const own = await only(crew);
  for (const refused of [
    await changeTask(own.id, today, some("X"), crew.id, other.who),
    await deleteTask(own.id, other.who),
    await finishTask(own.id, today, other.who),
    await saveTicks(own.id, today, [], null, other.who),
    await reopenTask(own.id, other.who),
    await undoTask(own.id, other.who),
    await changeTask(own.id, today, some("X"), other.id, crew.who), // onto someone else's list
  ])
    assert.ok(refused);
  assert.equal(await getTask(own.id, other.who), null);
  assert.equal(await changeTask(own.id, today, some("Mine"), crew.id, crew.who), null);

  await addTask(some("Set"), other.id, boss);
  const set = await only(other);
  assert.match((await changeTask(set.id, today, some("X"), other.id, other.who))!, /manager/);
  assert.match((await deleteTask(set.id, other.who))!, /manager/);
  assert.equal(await finishTask(set.id, today, other.who), null);
  assert.equal(await reopenTask(set.id, other.who), null);
  assert.equal((await only(other)).done, false);
});

it("a manager gives a task to everyone active, and moves one", async () => {
  const { addTask, changeTask, prisma, person, crew, other, manager, boss, only, list } = await load();
  const left = await person("Left", false);
  const title = `All ${randomUUID()}`;
  const { added } = await addTask(some(title), "everyone", boss);
  assert.equal(added, await prisma.hubTask.count({ where: { title } }));
  for (const user of [crew, other, manager]) assert.equal((await only(user)).title, title);
  assert.equal((await list(left)).length, 0);
  assert.ok((await addTask(some("X"), left.id, boss)).problem);

  const task = await only(crew);
  assert.equal(await changeTask(task.id, today, some("Moved"), other.id, boss), null);
  assert.equal((await list(crew)).length, 0);
  assert.equal((await list(other)).length, 2);
});

it("a checklist can be saved part done; every finished one is kept", async () => {
  const { prisma, addTask, changeTask, deleteTask, finishTask, saveTicks, undoTask, crew, only } = await load();
  await addTask(some("Van check", { repeats: "monthly", dueOn: today, checklist: ["Oil", "Tires", "Lights"] }), crew.id, crew.who);
  const { id } = await only(crew);
  assert.match((await finishTask(id, today, crew.who))!, /checklist/);
  assert.equal(await saveTicks(id, today, ["Oil", "Nonsense"], "Low tire", crew.who), null);
  assert.deepEqual([(await only(crew)).ticked, (await only(crew)).problems], [["Oil"], "Low tire"]);

  await changeTask(id, today, some("Van check", { repeats: "monthly", checklist: ["Lights", "Oil"] }), crew.id, crew.who);
  assert.deepEqual((await only(crew)).ticked, ["Oil"]);

  assert.equal(await finishTask(id, today, crew.who, { ticked: ["Oil"], problems: "Low tire" }), null);
  let task = await only(crew);
  assert.deepEqual([task.ticked, task.problems], [[], null]);
  assert.deepEqual([task.lastCheck?.total, task.lastCheck?.missed, task.lastCheck?.problems], [2, ["Lights"], "Low tire"]);
  assert.ok(await saveTicks(id, today, ["Oil"], null, crew.who)); // an old page

  assert.equal(await undoTask(id, crew.who), null);
  task = await only(crew);
  assert.deepEqual([task.ticked, task.problems, task.lastCheck], [["Oil"], "Low tire", null]);

  await finishTask(id, today, crew.who, { ticked: ["Oil", "Lights"], problems: null });
  assert.equal(await deleteTask(id, crew.who), null);
  const kept = await prisma.taskCheck.findMany({ where: { userId: crew.id } });
  assert.deepEqual(kept.map((c) => [c.title, c.missed, c.taskId]), [["Van check", [], null]]);
});

it("automatic tasks go to everyone once, also to people added later, and follow changes", async () => {
  const { prisma, addAutoTask, addCopies, changeAutoTask, removeAutoTask, finishTask, person, crew, other, boss, only, list } = await load();
  const auto = { title: "Timesheet", instructions: "By noon", repeats: "weekly" as const, day: null, checklist: [], truckTools: false, needsTruck: false };
  assert.ok(await addAutoTask({ ...auto, title: " " }, boss.userId));
  assert.ok(await addAutoTask({ ...auto, repeats: "monthly", day: 32 }, boss.userId));
  assert.equal(await addAutoTask(auto, boss.userId), null);
  await Promise.all([addCopies(), addCopies(), list(crew)]);
  const task = await only(crew);
  assert.deepEqual([(await list(crew)).length, task.title, task.instructions, task.dueOn, task.auto], [1, "Timesheet", "By noon", inDays(7), true]);
  assert.equal((await only(await person("New"))).title, "Timesheet");

  await prisma.hubTask.update({ where: { id: task.id }, data: { dueOn: inDays(-3) } });
  const { id } = await prisma.autoTask.findFirstOrThrow();
  assert.equal(await changeAutoTask(id, { ...auto, title: "Hours", repeats: "monthly", day: 31, checklist: ["Mon"] }), null);
  const late = await only(crew);
  assert.deepEqual([late.title, late.repeats, late.dueOn, late.items.length], ["Hours", "monthly", inDays(-3), 1]); // still overdue
  assert.notEqual((await only(other)).dueOn, inDays(7)); // moved to the new day

  await finishTask(late.id, late.dueOn, crew.who, { ticked: [], problems: null });
  await removeAutoTask(id);
  assert.equal((await list(crew)).length, 0);
  assert.equal(await prisma.taskCheck.count({ where: { userId: crew.id, title: "Hours" } }), 1);
});

it("the tools checklist follows the truck, and waits while there is none", async () => {
  const { prisma, addAutoTask, saveTicks, finishTask, truck, crew, other, boss, only, list } = await load();
  const van = await truck(crew.id, "Van 1", ["Drill", "Saw"]);
  await addAutoTask({ title: "Tools", instructions: null, repeats: "weekly", day: null, checklist: ["ignored"], truckTools: true, needsTruck: false }, boss.userId);
  assert.equal((await list(other)).length, 0);
  let task = await only(crew);
  assert.deepEqual(task.items.map((i) => [i.text, i.truck]), [["001 Drill", undefined], ["002 Saw", undefined]]);
  await saveTicks(task.id, task.dueOn, [van.tools[0]!.id], null, crew.who);

  await prisma.depot.update({ where: { id: van.id }, data: { assignedUserId: null } });
  assert.equal((await list(crew)).length, 0);
  assert.ok(await finishTask(task.id, task.dueOn, crew.who, { ticked: [], problems: null }));
  await prisma.depot.update({ where: { id: van.id }, data: { assignedUserId: crew.id } });
  await truck(crew.id, "Van 2", ["Ladder"]);
  const again = await only(crew);
  assert.equal(again.id, task.id);
  assert.deepEqual(again.items.map((i) => i.truck), ["Van 1", "Van 1", "Van 2"]);
  assert.equal(again.ticked.length, 1);
  await finishTask(task.id, task.dueOn, crew.who, { ticked: again.ticked, problems: null });
  task = await only(crew);
  assert.deepEqual([task.lastCheck?.truck, task.lastCheck?.missed.length], ["Van 1, Van 2", 2]);
});

it("automatic tasks and tasks for everyone leave out who can't open the hub", async () => {
  const { prisma, addAutoTask, addTask, crew, other, boss, list } = await load();
  const open = (hubPage: boolean) => prisma.user.update({ where: { id: crew.id }, data: { permissions: { ...PRESETS.fieldCrew, hubPage } } });
  await open(false);
  await addAutoTask({ title: "Later", instructions: null, repeats: "weekly", day: null, checklist: [], truckTools: false, needsTruck: false }, boss.userId);
  await addTask(some("All of us"), "everyone", boss);
  assert.deepEqual([(await list(crew)).length, (await list(other)).length], [0, 2]);
  await open(true);
  assert.deepEqual((await list(crew)).map((task) => task.title), ["Later"]);
});

it("an edit from an old page doesn't undo a tick; a new date on a completed one opens it again", async () => {
  const { addTask, changeTask, finishTask, crew, boss, only } = await load();
  await addTask(some("Wash", { repeats: "weekly" }), crew.id, crew.who);
  const { id } = await only(crew);
  await finishTask(id, today, crew.who);
  assert.match((await changeTask(id, today, some("Wash it", { repeats: "weekly" }), crew.id, boss))!, /just ticked/);
  assert.equal((await only(crew)).dueOn, inDays(7));

  await changeTask(id, inDays(7), some("Once"), crew.id, boss);
  await finishTask(id, today, crew.who);
  await changeTask(id, today, some("Only once"), crew.id, boss);
  assert.equal((await only(crew)).done, true);
  await changeTask(id, today, some("Only once", { dueOn: inDays(2) }), crew.id, boss);
  assert.equal((await only(crew)).done, false);
});

it("a moved task starts fresh, and its checks stay with who did them", async () => {
  const { prisma, addTask, changeTask, finishTask, saveTicks, crew, other, boss, only } = await load();
  const check = { repeats: "weekly" as const, checklist: ["Oil"] };
  await addTask(some("Check", check), crew.id, boss);
  const { id } = await only(crew);
  await finishTask(id, today, crew.who, { ticked: [], problems: "Leak" });
  await saveTicks(id, inDays(7), ["Oil"], "Noise", crew.who);
  assert.equal(await changeTask(id, inDays(7), some("Check", { ...check, dueOn: inDays(7) }), other.id, boss), null);
  const moved = await only(other);
  assert.deepEqual([moved.lastCheck, moved.ticked, moved.problems, moved.lastDoneAt], [null, [], null, null]);
  assert.equal(await prisma.taskCheck.count({ where: { userId: crew.id, problems: "Leak" } }), 1);
});

it("nothing counts as missed that wasn't on the page, and problems survive an emptied checklist", async () => {
  const { addTask, changeTask, finishTask, LIST_CHANGED, crew, only } = await load();
  await addTask(some("Check", { repeats: "weekly", checklist: ["Oil", "Tires"] }), crew.id, crew.who);
  const { id } = await only(crew);
  const page = { ticked: ["Oil"], shown: ["Oil"], problems: "Leak" };
  assert.equal(await finishTask(id, today, crew.who, page), LIST_CHANGED);
  assert.equal((await only(crew)).dueOn, today);
  await changeTask(id, today, some("Check", { repeats: "weekly" }), crew.id, crew.who);
  assert.equal(await finishTask(id, today, crew.who, page), null);
  const { lastCheck } = await only(crew);
  assert.deepEqual([lastCheck?.total, lastCheck?.missed, lastCheck?.problems], [0, [], "Leak"]);
});
