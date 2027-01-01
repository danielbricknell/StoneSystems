// Reads the file with everything from the old Employee Hub (a page on Claude),
// and works out what each part becomes here. No database, so tests can use it.
// Only needed once, for the switch-over: see docs/employee-hub-copy.md.

import { createHash } from "node:crypto";
import { MAX_COUNT, sameName } from "./supplies";
import { isStatus, type Status, type Urgency } from "./needs";
import type { Repeat } from "./tasks";
import { calendarDayOfMonth, isDateString, parseBusinessDateTime } from "./time";
import { initialsOf, nextNumber, readPrefix, sameNumber, tidyNumber } from "./tools";

type Doc = Record<string, unknown> & { id: string };
type List = { tasks: Doc[]; stock: Doc[]; tools: Doc[]; requests: Doc[] };
export type OldHub = {
  people: { id: string; name: string; label: string; initials: string | null; onTeam: boolean; list: List }[];
  company: Doc[];
  autoTasks: Doc[];
  shared: Doc[]; // a truck list everyone once shared
};

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const orNull = (value: unknown): string | null => text(value) || null;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const fields = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const docs = (value: unknown): Doc[] => list(value).map(fields).filter((doc): doc is Doc => text(doc.id) !== "");
const whole = (value: unknown): number => Math.min(MAX_COUNT, Math.max(0, Math.round(Number(value)) || 0));
const at = (value: unknown): Date | null => (typeof value === "number" && value > 0 && value < 8e15 ? new Date(value) : null);
/** The old hub kept only the day of some things: the middle of it, so it's that day everywhere. */
const onDay = (value: unknown): Date | null => (typeof value === "string" && isDateString(value) ? parseBusinessDateTime(`${value}T12:00`) : null);

/** Everyone mentioned anywhere: who set, did, asked, answered or had something. */
function mentioned(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((one) => mentioned(one, found));
  else
    for (const [key, one] of Object.entries(fields(value))) {
      if (["by", "who", "holder", "doneBy", "statusBy", "replyBy"].includes(key)) {
        if (text(one)) found.add(text(one));
      } else mentioned(one, found);
    }
  return found;
}

export function readOldHub(json: string): OldHub | null {
  let raw: Record<string, unknown>;
  try {
    raw = fields(JSON.parse(json));
  } catch {
    return null;
  }
  if (raw.format !== "old-employee-hub") return null;
  const team = docs(raw.people);
  const names = fields(raw.names);
  const lists = fields(raw.lists);
  const checkouts = new Map(docs(raw.checkouts).map((doc) => [doc.id, doc]));
  return {
    people: Array.from(new Set([...team.map((p) => p.id), ...Object.keys(lists), ...Array.from(mentioned([raw.company, raw.checkouts, raw.autoTasks, raw.lists]))])).map((id) => {
      const person = team.find((p) => p.id === id);
      const own = fields(lists[id]);
      return {
        id,
        name: text(names[id]) || text(person?.label) || "Unnamed person",
        label: text(person?.label),
        initials: orNull(person?.initials),
        onTeam: !!person,
        list: { tasks: docs(own.tasks), stock: docs(own.stock), tools: docs(own.tools), requests: docs(own.requests) },
      };
    }),
    // Who has a tool was kept apart from the tool once someone signed it out.
    company: docs(raw.company).map((tool) => {
      const out = checkouts.get(tool.id);
      return out ? { ...tool, holder: out.holder, since: out.since, history: list(out.history).length ? out.history : tool.history } : tool;
    }),
    autoTasks: docs(raw.autoTasks),
    shared: docs(raw.shared),
  };
}

/** The same old record always gets the same id here, so copying again adds nothing twice. */
export function idFor(...parts: string[]): string {
  const hex = createHash("sha256").update(["old-hub", ...parts].join("\n")).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Old id → id here. Missing or empty: left out. */
export type Choices = { people: Record<string, string>; trucks: Record<string, string>; offices: Record<string, string> };
export const SHARED = "shared"; // in `trucks`, for the shared list

export const OFFICE_NAMES: Record<string, string> = { charlotte: "Charlotte", raleigh: "Raleigh" };
export const hasCheck = (task: Doc): boolean => onDay(fields(task.lastCheck).date) !== null;
export const officesIn = (old: OldHub): string[] => Array.from(new Set(old.company.map((tool) => text(tool.branch)))).sort();

/** What's here already, to fit in with. */
export type Here = {
  trucks: { id: string; name: string; toolPrefix: string | null }[];
  tools: { id: string; depotId: string; company: boolean; number: string; description: string; active: boolean }[];
  supplies: { id: string; depotId: string; itemId: string | null; name: string }[];
  items: { id: string; name: string }[];
  autoTasks: { id: string; title: string }[];
  copies: { id: string; userId: string; autoTaskId: string | null }[];
  openRestocks: string[]; // supplies with a request still open
  companyPrefix: string;
};

const TYPES: Record<string, string> = { supplies: "Supplies", tool: "Tool", other: "Other" };
const URGENCIES: Record<string, Urgency> = { urgent: "urgent", week: "week" };
const repeatOf = (freq: unknown): Repeat => (freq === "weekly" || freq === "monthly" ? freq : "never");
const texts = (items: Record<string, unknown>[]): string[] => Array.from(new Set(items.map((item) => text(item.text)).filter(Boolean)));

/** Everything to add. `by`, who's copying, stands in for people who are left out. */
export function planCopy(old: OldHub, choices: Choices, here: Here, by: string, today: string) {
  const notes: string[] = [];
  const person = (id: unknown): string | null => choices.people[text(id)] || null;
  let standIns = 0;
  /** Who did something: `owner` when the old hub doesn't say. */
  const doer = (id: unknown, owner: string): string => {
    if (!text(id)) return owner;
    if (!person(id)) standIns += 1;
    return person(id) ?? by;
  };
  const truckOf = (id: string) => here.trucks.find((truck) => truck.id === choices.trucks[id]);

  // ---- Tools: numbers are only used once per truck, and once for the company ----
  const tools: { id: string; depotId: string; company: boolean; number: string; description: string; holderId: string | null; heldSince: Date | null; createdAt?: Date }[] = [];
  const moves: { id: string; toolId: string; holderId: string | null; movedById: string; movedAt: Date }[] = [];
  const toolIds = new Map<string, string>(); // whose truck and old id → here
  let lostMoves = 0;
  // `group`: everything that comes in with it, so a tool that needs another number doesn't get one of theirs.
  function addTool(doc: Doc, whose: string, group: Doc[], place: { id: string; name: string }, company: boolean, hold: { holderId: string | null; heldSince: Date | null }): string {
    const id = idFor("tool", whose, doc.id);
    const description = text(doc.desc) || "No description";
    const typed = tidyNumber(text(doc.num));
    const copied = here.tools.find((t) => t.id === id);
    const near = [...here.tools.filter((t) => t.active), ...tools].filter((t) => t.company === company && (company || t.depotId === place.id));
    const same = near.find((t) => t.id !== id && typed && sameNumber(t.number, typed));
    if (!copied && same && sameName(same.description, description) && here.tools.some((t) => t.id === same.id)) {
      toolIds.set(`${whose}/${doc.id}`, same.id);
      notes.push(`${typed} ${description} (${place.name}) is here already, so it isn't added again${company ? ", and who had it in the old hub isn't copied" : ""}.`);
      return same.id;
    }
    const number = copied?.number ?? (typed && !same ? typed : nextNumber([...near.map((t) => t.number), ...group.map((other) => tidyNumber(text(other.num)))], company ? here.companyPrefix : ""));
    if (!copied && number !== typed) notes.push(`${description} (${place.name}) gets number ${number}${typed ? `, because ${typed} is used for ${same!.description}` : ", because it had none"}.`);
    toolIds.set(`${whose}/${doc.id}`, id);
    tools.push({ id, depotId: place.id, company, number, description, ...hold, ...(at(doc.created) ? { createdAt: at(doc.created)! } : {}) });
    return id;
  }

  const prefixes: { depotId: string; toolPrefix: string }[] = [];
  const inTrucks = old.people.flatMap((p) => p.list.tools);
  for (const doc of inTrucks.filter((tool, i) => inTrucks.findIndex((other) => other.id === tool.id) !== i))
    notes.push(`${text(doc.num)} ${text(doc.desc)} is in two trucks in the old hub, and comes into both. Take it off the wrong one.`);
  for (const { id, name, label, initials, list: own } of old.people) {
    const truck = truckOf(id);
    if (!truck || own.tools.length === 0) continue;
    const sorted = [...own.tools].sort((a, b) => text(a.num).localeCompare(text(b.num), undefined, { numeric: true }));
    for (const doc of sorted) addTool(doc, id, own.tools, truck, false, { holderId: null, heldSince: null });
    const shownAs = initials ?? initialsOf(label || name); // as the old hub did
    const prefix = readPrefix(shownAs);
    if (prefix === "invalid") notes.push(`Tools in ${truck.name} were labelled ${shownAs}-… in the old hub. That can't be used here, so set its tool prefix yourself.`);
    if (!prefix || prefix === "invalid" || truck.toolPrefix === prefix) continue;
    const used = [...here.trucks.map((t) => t.toolPrefix), ...prefixes.map((p) => p.toolPrefix)].includes(prefix);
    if (!truck.toolPrefix && !used && !prefixes.some((p) => p.depotId === truck.id)) prefixes.push({ depotId: truck.id, toolPrefix: prefix });
    else notes.push(`Tools in ${truck.name} were labelled ${prefix}-… in the old hub, and are ${truck.toolPrefix ? `${truck.toolPrefix}-…` : "without that"} here.`);
  }

  for (const doc of old.company) {
    const officeId = choices.offices[text(doc.branch)];
    if (!officeId) continue;
    const branch = text(doc.branch);
    const holder = text(doc.holder);
    const holderId = person(holder);
    const history = list(doc.history).map(fields);
    const heldSince = holderId ? (at(history[0]?.at) ?? onDay(doc.since) ?? at(doc.created) ?? new Date()) : null;
    const id = addTool(doc, "company", old.company, { id: officeId, name: OFFICE_NAMES[branch] ?? branch }, true, { holderId, heldSince });
    if (id !== idFor("tool", "company", doc.id)) continue;
    if (holder && !holderId) notes.push(`${text(doc.num)} ${text(doc.desc)} was signed out to someone who is left out, so it comes in as available.`);
    history.forEach((move, i) => {
      const who = text(move.who);
      const movedAt = at(move.at);
      if (!movedAt || (who && !person(who))) {
        lostMoves += 1;
        return;
      }
      moves.push({ id: idFor("move", doc.id, String(movedAt.getTime()), String(history.length - i)), toolId: id, holderId: who ? person(who) : null, movedById: doer(move.by, by), movedAt });
    });
  }

  // ---- Truck supplies ----
  const supplies: { id: string; depotId: string; itemId: string | null; name: string; unit: string | null; count: number; alertBelow: number; createdAt?: Date }[] = [];
  const supplyIds = new Map<string, string>();
  const stock = [...old.people.map((p) => ({ key: p.id, docs: p.list.stock })), { key: SHARED, docs: old.shared }];
  for (const { key, docs: ones } of stock) {
    const truck = truckOf(key);
    if (!truck) continue;
    for (const doc of ones) {
      const typed = text(doc.name) || "No name";
      const id = idFor("supply", key, doc.id);
      const item = here.items.find((i) => sameName(i.name, typed)) ?? null;
      const name = item?.name ?? typed;
      const same = [...here.supplies, ...supplies].find((s) => s.id !== id && s.depotId === truck.id && ((item && s.itemId === item.id) || sameName(s.name, name)));
      supplyIds.set(`${key}/${doc.id}`, same?.id ?? id);
      if (same) notes.push(`${name} is on ${truck.name} already, so the old count of ${whole(doc.qty)} isn't used.`);
      else
        supplies.push({ id, depotId: truck.id, itemId: item?.id ?? null, name, unit: orNull(doc.unit), count: whole(doc.qty), alertBelow: whole(doc.min), ...(at(doc.created) ? { createdAt: at(doc.created)! } : {}) });
    }
  }

  // ---- Automatic tasks ----
  const autoTasks = old.autoTasks.map((doc) => {
    const title = text(doc.title) || "Untitled";
    const id = idFor("auto", doc.id);
    const same = here.autoTasks.find((auto) => auto.id !== id && sameName(auto.title, title));
    if (same) notes.push(`The automatic task "${title}" is here already, so that one is used.`);
    const truckTools = doc.source === "tools";
    return {
      oldId: doc.id,
      add: !same,
      row: {
        id: same?.id ?? id,
        title,
        instructions: orNull(doc.notes),
        repeats: doc.freq === "weekly" ? ("weekly" as const) : ("monthly" as const),
        day: Math.min(31, Math.max(1, whole(doc.day) || 1)),
        checklist: truckTools ? [] : texts(list(doc.checklist).map((line) => ({ text: line }))),
        truckTools,
        needsTruck: truckTools,
        createdById: doer(doc.by, by),
      },
    };
  });

  // ---- Tasks and their last check ----
  const tasks = [];
  const checks = [];
  const taken = new Map(here.copies.filter((copy) => copy.autoTaskId).map((copy) => [`${copy.userId}/${copy.autoTaskId}`, copy.id]));
  const copiedTasks = new Set(here.copies.map((copy) => copy.id));
  for (const { id: pid, name, list: own } of old.people) {
    const userId = person(pid);
    if (!userId) continue;
    for (const doc of own.tasks) {
      const id = idFor("task", pid, doc.id);
      // The first ones were made before the old hub kept which automatic task they came from.
      const from = (a: (typeof autoTasks)[number]) =>
        text(doc.tpl) ? a.oldId === text(doc.tpl) : !a.row.truckTools && a.row.title === text(doc.title) && list(doc.checklist).length > 0;
      const auto = autoTasks.find(from)?.row;
      const title = auto?.title ?? (text(doc.title) || "Untitled");
      const items = list(doc.checklist).map(fields);
      const ticked = items.filter((item) => item.done === true);
      const dueOn = typeof doc.due === "string" && isDateString(doc.due) ? doc.due : today;
      if (dueOn !== doc.due) notes.push(`${name}'s task "${title}" had no due date, so it's due today.`);
      const check = fields(doc.lastCheck);
      const checkedAt = onDay(check.date);
      // Their copy may have been made here already, by itself.
      const key = `${userId}/${auto?.id}`;
      const copy = auto && !copiedTasks.has(id) ? taken.get(key) : undefined;
      if (auto && !copy) taken.set(key, id);
      if (checkedAt)
        checks.push({
          id: idFor("check", pid, doc.id, text(check.date)),
          taskId: copy ?? id,
          userId,
          title,
          truck: truckOf(pid)?.name ?? null,
          total: whole(check.total),
          missed: list(check.missed).map(text).filter(Boolean),
          problems: orNull(check.notes),
          doneById: doer(check.by, userId),
          doneAt: checkedAt,
        });
      if (copy) {
        notes.push(`${name} has "${title}" here already, so the old due date (${dueOn}) and what was ticked so far aren't used.`);
        continue;
      }
      const doneAt = onDay(doc.doneOn) ?? onDay(doc.lastDone);
      tasks.push({
        id,
        userId,
        autoTaskId: auto?.id ?? null,
        title: auto ? "" : title,
        instructions: auto ? null : orNull(doc.notes),
        repeats: auto ? ("never" as const) : repeatOf(doc.freq),
        dueOn,
        day: whole(doc.day) >= 1 && whole(doc.day) <= 31 ? whole(doc.day) : calendarDayOfMonth(dueOn),
        checklist: auto ? [] : texts(items),
        ticked: auto?.truckTools ? ticked.map((item) => toolIds.get(`${pid}/${text(item.tool)}`)).filter((tool): tool is string => !!tool) : texts(ticked),
        problems: orNull(doc.checkNotes),
        done: !auto && doc.done === true,
        lastDoneAt: doneAt,
        lastDoneById: doneAt ? doer(doc.doneBy, userId) : null,
        setById: doer(doc.by, userId),
        ...(at(doc.created) ? { createdAt: at(doc.created)! } : {}),
      });
    }
  }

  // ---- What people asked for ----
  const needs = [];
  const open = new Set(here.openRestocks);
  for (const { id: pid, list: own } of old.people) {
    const userId = person(pid);
    if (!userId) continue;
    for (const doc of own.requests) {
      const truck = truckOf(pid);
      const restock = !!text(doc.restock) && !!truck;
      const status: Status = isStatus(doc.status) ? doc.status : "requested";
      // Only one open request per supply; a second one keeps its text.
      let supplyId = restock ? (supplyIds.get(`${pid}/${text(doc.restock)}`) ?? null) : null;
      if (supplyId && (status === "requested" || status === "ordered" || status === "ready")) {
        if (open.has(supplyId)) supplyId = null;
        else open.add(supplyId);
      }
      needs.push({
        id: idFor("need", pid, doc.id),
        requestedById: userId,
        what: (restock ? text(doc.item).replace(/ \(restock\)$/, "") : text(doc.item)) || "Not filled in",
        type: restock ? null : (TYPES[text(doc.type)] ?? "Other"),
        quantity: whole(doc.qty) || null,
        urgency: URGENCIES[text(doc.urgency)] ?? ("whenever" as const),
        notes: orNull(doc.notes),
        restock,
        depotId: restock ? truck!.id : null,
        supplyId,
        status,
        statusById: status === "requested" || !text(doc.statusBy) ? null : doer(doc.statusBy, by),
        statusAt: status === "requested" ? null : at(doc.statusAt),
        reply: orNull(doc.reply),
        repliedById: orNull(doc.reply) && text(doc.replyBy) ? doer(doc.replyBy, by) : null,
        createdAt: at(doc.created) ?? new Date(),
      });
    }
  }

  if (lostMoves > 0) notes.push(`Past sign-outs of company tools by people who are left out aren't copied (${lostMoves}).`);
  if (standIns > 0) notes.push(`What was set or done by people who are left out gets your name (${standIns}).`);
  return { autoTasks: autoTasks.filter((a) => a.add).map((a) => a.row), tasks, checks, supplies, tools, moves, needs, prefixes, notes };
}
export type Plan = ReturnType<typeof planCopy>;
