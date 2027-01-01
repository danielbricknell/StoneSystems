"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isId, str } from "@/lib/form-data";
import { requireHub, requireHubManager } from "@/lib/hub";
import {
  addAutoTask,
  addTask,
  changeAutoTask,
  changeTask,
  deleteTask,
  finishTask,
  getTask,
  LIST_CHANGED,
  removeAutoTask,
  reopenTask,
  saveTicks,
  undoTask,
  type AutoInput,
} from "@/lib/task-records";
import { isRepeat, readChecklist, type TaskInput } from "@/lib/tasks";
import type { FormResult } from "./actions";

const refresh = () => revalidatePath("/hub", "layout");
const GONE = "That task is no longer on the list.";

/** Someone's list: your own, or as a manager someone else's. */
const listHref = (ownerId: string, me: string) => (ownerId === me ? "/hub/tasks" : `/hub/tasks?show=${ownerId}`);

function readTask(formData: FormData): TaskInput {
  const repeats = str(formData, "repeats");
  return {
    title: str(formData, "title") ?? "",
    instructions: str(formData, "instructions"),
    repeats: isRepeat(repeats) ? repeats : "never",
    dueOn: str(formData, "dueOn") ?? "",
    checklist: readChecklist(str(formData, "checklist")),
  };
}

export async function newTask(last: FormResult, formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const assign = str(formData, "assign") ?? hub.userId;
  if (assign !== "everyone" && !isId(assign)) return { ...last, problem: "Choose someone from the list." };
  const { problem, added } = await addTask(readTask(formData), assign, hub);
  if (problem) return { ...last, problem };
  refresh();
  return { problem: null, saved: last.saved + 1, note: added > 1 ? `Task added for ${added} people.` : "Task added." };
}

export async function saveTask(taskId: string, seen: string, last: FormResult, formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const task = isId(taskId) ? await getTask(taskId, hub) : null;
  if (!task) return { ...last, problem: GONE };
  const assign = str(formData, "assign") ?? task.userId;
  const problem = isId(assign) ? await changeTask(taskId, seen, readTask(formData), assign, hub) : "Choose someone from the list.";
  if (problem) return { ...last, problem };
  refresh();
  redirect(listHref(assign, hub.userId));
}

export async function dropTask(taskId: string) {
  const hub = await requireHub();
  const task = isId(taskId) ? await getTask(taskId, hub) : null;
  const problem = task && (await deleteTask(taskId, hub));
  if (problem) throw new Error(problem); // the button isn't shown to them
  refresh();
  redirect(listHref(task?.userId ?? hub.userId, hub.userId));
}

// ---- Ticking. `seen` is the due date on the page (lib/task-records.ts). ----

export async function tick(taskId: string, seen: string, last: FormResult, _formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const problem = isId(taskId) ? await finishTask(taskId, seen, hub) : GONE;
  refresh();
  return { ...last, problem };
}

export async function untick(taskId: string, last: FormResult, _formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const problem = isId(taskId) ? await reopenTask(taskId, hub) : GONE;
  refresh();
  return { ...last, problem };
}

export async function undo(taskId: string, last: FormResult, _formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const problem = isId(taskId) ? await undoTask(taskId, hub) : GONE;
  refresh();
  return { ...last, problem };
}

const readTicks = (formData: FormData) => ({
  ticked: formData.getAll("ticked").map(String),
  shown: formData.getAll("shown").map(String),
  problems: str(formData, "problems"),
});

export async function saveCheck(taskId: string, seen: string, last: FormResult, formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const { ticked, problems } = readTicks(formData);
  const problem = isId(taskId) ? await saveTicks(taskId, seen, ticked, problems, hub) : GONE;
  // Not refreshed: that would put the new due date on an old page.
  if (problem) return { ...last, problem };
  refresh();
  return { problem: null, saved: last.saved + 1, note: "Progress saved." };
}

export async function finishCheck(taskId: string, seen: string, last: FormResult, formData: FormData): Promise<FormResult> {
  const hub = await requireHub();
  const task = isId(taskId) ? await getTask(taskId, hub) : null;
  if (!task) return { ...last, problem: GONE };
  const problem = await finishTask(taskId, seen, hub, readTicks(formData));
  if (problem === LIST_CHANGED) refresh(); // shows what's new
  if (problem) return { ...last, problem };
  refresh();
  redirect(listHref(task.userId, hub.userId));
}

// ---- Automatic tasks (managers) ----

function readAuto(formData: FormData): AutoInput {
  const { dueOn: _, ...task } = readTask(formData);
  const day = str(formData, "day");
  return {
    ...task,
    day: day && /^\d{1,2}$/.test(day) ? Number(day) : null,
    truckTools: str(formData, "list") === "tools",
    needsTruck: str(formData, "who") === "truck",
  };
}

export async function newAutoTask(last: FormResult, formData: FormData): Promise<FormResult> {
  const { userId } = await requireHubManager();
  const problem = await addAutoTask(readAuto(formData), userId);
  if (problem) return { ...last, problem };
  refresh();
  return { problem: null, saved: last.saved + 1, note: "Automatic task added." };
}

export async function saveAutoTask(autoTaskId: string, last: FormResult, formData: FormData): Promise<FormResult> {
  await requireHubManager();
  const problem = isId(autoTaskId) ? await changeAutoTask(autoTaskId, readAuto(formData)) : GONE;
  if (problem) return { ...last, problem };
  refresh();
  redirect("/hub/tasks/automatic");
}

export async function dropAutoTask(autoTaskId: string) {
  await requireHubManager();
  if (isId(autoTaskId)) await removeAutoTask(autoTaskId);
  refresh();
  redirect("/hub/tasks/automatic");
}
