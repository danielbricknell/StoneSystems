// Every change to tasks, automatic tasks and finished checklists goes through
// here (Employee Hub). Server-only.
//
// Each change returns what to tell the person, or null when it worked.

import { Prisma } from "@prisma/client";
import { SYSTEM_USER_EMAIL } from "./constants";
import { oneAtATime } from "./one-at-a-time";
import { prisma } from "./prisma";
import { isOn, readPermissions } from "./permission-rules";
import { countTasks, firstDue, keptDay, nextDue, taskProblem, textProblem, UNDO_MINUTES, type Item, type Repeat, type TaskInput } from "./tasks";
import { businessDateString, calendarDayOfMonth } from "./time";
import { toolLabel } from "./tools";

type Db = Prisma.TransactionClient;
type Result = string | null;
type Who = { userId: string; manages: boolean };

const GONE = "That task is no longer on the list.";
const MOVED_ON = "Someone has just ticked this off or changed it. Go back to Tasks to see it.";
export const LIST_CHANGED = "The checklist has just changed. Look at what's new, then finish it.";

const ACTIVE = { active: true, email: { not: SYSTEM_USER_EMAIL } } satisfies Prisma.UserWhereInput;

const NAME = { select: { id: true, fullName: true } } as const;
const WITH_ALL = {
  autoTask: true,
  setBy: NAME,
  lastDoneBy: NAME,
  checks: { orderBy: { doneAt: "desc" }, take: 1 },
  user: {
    include: {
      assignedDepots: {
        where: { type: "vehicle" },
        orderBy: { name: "asc" },
        include: { tools: { where: { active: true, company: false }, orderBy: { number: "asc" } } },
      },
    },
  },
} satisfies Prisma.HubTaskInclude;

type Row = Prisma.HubTaskGetPayload<{ include: typeof WITH_ALL }>;
type Truck = Row["user"]["assignedDepots"][number];

function itemsOf({ autoTask, checklist, user }: Row): Item[] {
  if (!autoTask?.truckTools) return (autoTask ?? { checklist }).checklist.map((text) => ({ key: text, text }));
  const trucks: Truck[] = user.assignedDepots;
  return trucks.flatMap((truck) =>
    truck.tools.map((tool) => ({
      key: tool.id,
      text: `${toolLabel(tool.number, truck.toolPrefix)} ${tool.description}`,
      ...(trucks.length > 1 ? { truck: truck.name } : {}),
    })),
  );
}

/** A task as it's shown: an automatic one with what it says today. */
function view(row: Row) {
  const { autoTask } = row;
  const items = itemsOf(row);
  return {
    id: row.id,
    userId: row.userId,
    auto: !!autoTask,
    title: autoTask?.title ?? row.title,
    instructions: autoTask ? autoTask.instructions : row.instructions,
    repeats: (autoTask ?? row).repeats as Repeat,
    day: (autoTask ?? row).day,
    dueOn: row.dueOn,
    done: row.done,
    items,
    ticked: items.filter((item) => row.ticked.includes(item.key)).map((item) => item.key),
    problems: row.problems,
    lastDoneAt: row.lastDoneAt,
    lastDoneBy: row.lastDoneBy,
    setBy: row.setBy,
    lastCheck: row.checks[0] ?? null,
    truck: row.user.assignedDepots.map((truck) => truck.name).join(", ") || null,
    undo: row.undo !== null,
  };
}
export type TaskView = ReturnType<typeof view>;

/** An automatic task for people with a truck isn't shown to someone without one; their copy waits. */
const shown = (row: Row): boolean => !row.autoTask?.needsTruck || row.user.assignedDepots.length > 0;

async function find(db: Db, taskId: string): Promise<TaskView | null> {
  const row = await db.hubTask.findUnique({ where: { id: taskId }, include: WITH_ALL });
  return row && shown(row) ? view(row) : null;
}

export const mayTick = (task: TaskView, who: Who): boolean => who.manages || task.userId === who.userId;
/** What a manager or an automatic task put on someone's list can only be ticked. */
export const mayChange = (task: TaskView, who: Who): boolean =>
  !task.auto && (who.manages || (task.userId === who.userId && task.setBy.id === who.userId));

/** Everyone who can open the hub: nobody else would see a task. */
export async function hubPeople(userIds?: string[], db: Db = prisma) {
  const people = await db.user.findMany({
    where: { ...ACTIVE, ...(userIds ? { id: { in: userIds } } : {}) },
    select: {
      id: true,
      isAdmin: true,
      permissions: true,
      hubTasks: { select: { autoTaskId: true } },
      _count: { select: { assignedDepots: { where: { type: "vehicle" } } } },
    },
  });
  return people.filter((person) => isOn({ admin: person.isAdmin, permissions: readPermissions(person.permissions) }, "hubPage"));
}

/** One task, for someone who may see it. */
export async function getTask(taskId: string, who: Who): Promise<TaskView | null> {
  const task = await find(prisma, taskId);
  return task && mayTick(task, who) ? task : null;
}

/** Gives people the automatic tasks they don't have yet. */
export async function addCopies(userIds?: string[]): Promise<void> {
  const autoTasks = await prisma.autoTask.findMany();
  if (autoTasks.length === 0) return;
  const people = await hubPeople(userIds);
  const today = businessDateString();
  const missing = people.flatMap((person) =>
    autoTasks
      .filter((auto) => (!auto.needsTruck || person._count.assignedDepots > 0) && !person.hubTasks.some((task) => task.autoTaskId === auto.id))
      .map((auto) => ({ userId: person.id, autoTaskId: auto.id, dueOn: firstDue(auto, today), day: auto.day, setById: auto.createdById })),
  );
  // Someone else may be looking at the same list right now.
  if (missing.length > 0) await prisma.hubTask.createMany({ data: missing, skipDuplicates: true });
}

/** Everything on these people's lists. */
export async function tasksOf(userIds: string[]): Promise<TaskView[]> {
  await addCopies(userIds);
  const rows = await prisma.hubTask.findMany({ where: { userId: { in: userIds } }, include: WITH_ALL });
  return rows.filter(shown).map(view);
}

export async function taskCounts(userIds: string[]): Promise<Map<string, ReturnType<typeof countTasks>>> {
  const today = businessDateString();
  const tasks = await tasksOf(userIds);
  return new Map(userIds.map((id) => [id, countTasks(tasks.filter((task) => task.userId === id), today)]));
}

// ---- Adding and changing ----

async function peopleProblem(db: Db, userIds: string[]): Promise<Result> {
  const found = (await hubPeople(userIds, db)).length;
  return found === userIds.length && found > 0 ? null : "Choose someone who is active and can open the Employee Hub in Manage Team.";
}

/** Adds a task to someone's list, or to everyone's. Who doesn't manage the hub adds only to their own. */
export async function addTask(input: TaskInput, forWho: string | "everyone", who: Who): Promise<{ problem: Result; added: number }> {
  const stop = (problem: Result) => ({ problem, added: 0 });
  if (!who.manages && forWho !== who.userId) return stop("You can only add tasks to your own list.");
  const wrong = taskProblem(input);
  if (wrong) return stop(wrong);
  const userIds = forWho === "everyone" ? (await hubPeople()).map(({ id }) => id) : [forWho];
  const unknown = await peopleProblem(prisma, userIds);
  if (unknown) return stop(unknown);
  const data = { ...input, title: input.title.trim(), day: calendarDayOfMonth(input.dueOn), setById: who.userId };
  await prisma.hubTask.createMany({ data: userIds.map((userId) => ({ ...data, userId })) });
  return { problem: null, added: userIds.length };
}

const changing = <T>(taskId: string, change: (tx: Db) => Promise<T>) => oneAtATime(`hub-task:${taskId}`, change);

/** `userId`: whose list it goes on. Someone else's only for managers. `seen`: as for finishTask. */
export async function changeTask(taskId: string, seen: string, input: TaskInput, userId: string, who: Who): Promise<Result> {
  const wrong = taskProblem(input);
  if (wrong) return wrong;
  return changing(taskId, async (tx) => {
    const task = await find(tx, taskId);
    if (!task || !mayTick(task, who)) return GONE;
    if (!mayChange(task, who)) return "A manager set this task, so only a manager can change it.";
    if (task.dueOn !== seen) return MOVED_ON;
    const moves = userId !== task.userId;
    if (moves) {
      if (!who.manages) return "You can only add tasks to your own list.";
      const unknown = await peopleProblem(tx, [userId]);
      if (unknown) return unknown;
      // Finished checks are about who did them, so they don't go along.
      await tx.taskCheck.updateMany({ where: { taskId }, data: { taskId: null } });
    }
    await tx.hubTask.update({
      where: { id: taskId },
      data: {
        ...input,
        title: input.title.trim(),
        userId,
        day: keptDay(task, input),
        ticked: task.ticked.filter((key) => input.checklist.includes(key)),
        // A new date on a completed one: it has to be done again.
        done: task.done && input.repeats === "never" && input.dueOn === task.dueOn,
        undo: Prisma.DbNull,
        ...(moves ? { setById: who.userId, ticked: [], problems: null, done: false, lastDoneAt: null, lastDoneById: null } : {}),
      },
    });
    return null;
  });
}

/** Its finished checks stay. */
export async function deleteTask(taskId: string, who: Who): Promise<Result> {
  return changing(taskId, async (tx) => {
    const task = await find(tx, taskId);
    if (!task) return null; // gone already
    if (!mayTick(task, who)) return GONE;
    if (!mayChange(task, who)) return "A manager set this task, so only a manager can delete it.";
    await tx.hubTask.delete({ where: { id: taskId } });
    return null;
  });
}

// ---- Ticking ----

type Undo = { dueOn: string; ticked: string[]; problems: string | null; lastDoneAt: string | null; lastDoneById: string | null; checkId: string | null };

/**
 * Ticks a task off. One with a checklist comes with what was ticked and any
 * problems, and leaves a finished check. `seen` is the due date that was on
 * the page: if it has changed, this tick was already done. `shown` is what was
 * on the checklist there, so nothing counts as missed that nobody saw.
 */
export function finishTask(taskId: string, seen: string, who: Who, check?: { ticked: string[]; problems: string | null; shown?: string[] }): Promise<Result> {
  return changing(taskId, async (tx) => {
    const task = await find(tx, taskId);
    if (!task || !mayTick(task, who)) return GONE;
    if (task.done || task.dueOn !== seen) return MOVED_ON;
    if (task.items.length > 0 && !check) return "This task has a checklist. Open it to finish it.";
    const shown = check?.shown;
    if (shown && task.items.some((item) => !shown.includes(item.key))) return LIST_CHANGED;
    const now = new Date();
    const made =
      check && (task.items.length > 0 || check.problems) // emptied meanwhile: the problems still count
        ? await tx.taskCheck.create({
            data: {
              taskId,
              userId: task.userId,
              title: task.title,
              truck: task.truck,
              total: task.items.length,
              missed: task.items.filter((item) => !check.ticked.includes(item.key)).map((item) => item.text),
              problems: check.problems,
              doneById: who.userId,
              doneAt: now,
            },
          })
        : null;
    const undo: Undo = {
      dueOn: task.dueOn,
      ticked: check?.ticked ?? task.ticked,
      problems: check?.problems ?? null,
      lastDoneAt: task.lastDoneAt?.toISOString() ?? null,
      lastDoneById: task.lastDoneBy?.id ?? null,
      checkId: made?.id ?? null,
    };
    await tx.hubTask.update({
      where: { id: taskId },
      data: {
        ...(task.repeats === "never"
          ? { done: true, ticked: undo.ticked, problems: undo.problems }
          : { dueOn: nextDue(task, businessDateString(now)), ticked: [], problems: null }),
        lastDoneAt: now,
        lastDoneById: who.userId,
        undo,
      },
    });
    return null;
  });
}

/** Keeps a checklist that's part done. */
export function saveTicks(taskId: string, seen: string, ticked: string[], problems: string | null, who: Who): Promise<Result> {
  return changing(taskId, async (tx) => {
    const task = await find(tx, taskId);
    if (!task || !mayTick(task, who)) return GONE;
    if (task.done || task.dueOn !== seen) return MOVED_ON;
    const keys = task.items.map((item) => item.key).filter((key) => ticked.includes(key));
    await tx.hubTask.update({ where: { id: taskId }, data: { ticked: keys, problems, undo: Prisma.DbNull } });
    return null;
  });
}

const undoFrom = () => new Date(Date.now() - UNDO_MINUTES * 60_000);

/** The last task this person ticked, while it can still be undone. */
export async function lastTicked(who: Who): Promise<TaskView | null> {
  const row = await prisma.hubTask.findFirst({
    where: { lastDoneById: who.userId, lastDoneAt: { gt: undoFrom() } },
    orderBy: { lastDoneAt: "desc" },
    include: WITH_ALL,
  });
  const task = row && shown(row) ? view(row) : null;
  return task?.undo && mayTick(task, who) ? task : null;
}

/** As if it wasn't ticked: the due date, the ticks and the finished check go back. */
export function undoTask(taskId: string, who: Who): Promise<Result> {
  return changing(taskId, async (tx) => {
    const task = await find(tx, taskId);
    if (!task || !mayTick(task, who)) return GONE;
    const row = await tx.hubTask.findUniqueOrThrow({ where: { id: taskId } });
    if (!row.undo || row.lastDoneById !== who.userId || !row.lastDoneAt || row.lastDoneAt < undoFrom()) return "It's too late to undo this.";
    const { checkId, lastDoneAt, ...before } = row.undo as Undo;
    if (checkId) await tx.taskCheck.deleteMany({ where: { id: checkId } });
    await tx.hubTask.update({
      where: { id: taskId },
      data: { ...before, done: false, lastDoneAt: lastDoneAt ? new Date(lastDoneAt) : null, undo: Prisma.DbNull },
    });
    return null;
  });
}

/** Puts a completed one-time task back on the list. Its finished check stays. */
export function reopenTask(taskId: string, who: Who): Promise<Result> {
  return changing(taskId, async (tx) => {
    const task = await find(tx, taskId);
    if (!task || !mayTick(task, who)) return GONE;
    await tx.hubTask.update({ where: { id: taskId }, data: { done: false, undo: Prisma.DbNull } });
    return null;
  });
}

// ---- Automatic tasks (managers) ----

export type AutoInput = {
  title: string;
  instructions: string | null;
  repeats: Repeat;
  day: number | null;
  checklist: string[];
  truckTools: boolean;
  needsTruck: boolean;
};

function readAuto(input: AutoInput): string | Omit<Prisma.AutoTaskUncheckedCreateInput, "createdById"> {
  const wrong = textProblem(input);
  if (wrong) return wrong;
  if (input.repeats === "never") return "Choose how often it repeats.";
  if (input.repeats === "monthly" && (!input.day || input.day > 31)) return "The day of the month has to be from 1 to 31.";
  return {
    ...input,
    title: input.title.trim(),
    day: input.repeats === "monthly" ? input.day! : 1,
    checklist: input.truckTools ? [] : input.checklist,
    needsTruck: input.needsTruck || input.truckTools, // no truck, no tools
  };
}

export async function addAutoTask(input: AutoInput, userId: string): Promise<Result> {
  const data = readAuto(input);
  if (typeof data === "string") return data;
  await prisma.autoTask.create({ data: { ...data, createdById: userId } });
  await addCopies();
  return null;
}

export async function changeAutoTask(autoTaskId: string, input: AutoInput): Promise<Result> {
  const data = readAuto(input);
  if (typeof data === "string") return data;
  const today = businessDateString();
  const problem = await prisma.$transaction(async (tx) => {
    const before = await tx.autoTask.findUnique({ where: { id: autoTaskId } });
    if (!before) return "That automatic task has been removed.";
    const after = await tx.autoTask.update({ where: { id: autoTaskId }, data });
    // What's already due stays due; the rest goes to the new day.
    if (before.repeats !== after.repeats || before.day !== after.day) {
      await tx.hubTask.updateMany({
        where: { autoTaskId, dueOn: { gt: today } },
        data: { dueOn: firstDue(after, today), day: after.day, undo: Prisma.DbNull },
      });
    }
    return null;
  });
  if (!problem) await addCopies();
  return problem;
}

/** Takes it off everyone's list. Finished checks stay. */
export async function removeAutoTask(autoTaskId: string): Promise<void> {
  await prisma.autoTask.deleteMany({ where: { id: autoTaskId } });
}
