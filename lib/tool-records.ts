// Every change to a tool goes through here (Employee Hub), one at a time, so
// two people can't take the same tool or the same number. Server-only.
//
// Each function returns what to tell the person, or null when it worked.

import type { Prisma } from "@prisma/client";
import { SYSTEM_USER_EMAIL } from "./constants";
import { prisma } from "./prisma";
import { getSetting } from "./settings";
import { holdProblem, nextNumber, sameNumber, tidyNumber } from "./tools";

type Tx = Prisma.TransactionClient;
type Result = string | null;

const GONE = "That tool is no longer on the list.";

const oneAtATime = (change: (tx: Tx) => Promise<Result>): Promise<Result> =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tools'))`;
    return change(tx);
  });

/** The tools that can't share a number: the truck's own, or all company tools. */
const sharing = (depotId: string, company: boolean): Prisma.ToolWhereInput =>
  company ? { company: true, active: true } : { company: false, active: true, depotId };

async function numberProblem(tx: Tx, number: string, tool: { depotId: string; company: boolean; id?: string }): Promise<Result> {
  const others = await tx.tool.findMany({ where: sharing(tool.depotId, tool.company), select: { id: true, number: true } });
  const taken = others.find((other) => other.id !== tool.id && sameNumber(other.number, number));
  return taken ? `Number ${taken.number} is already used${tool.company ? " by another company tool" : " in that truck"}.` : null;
}

async function placeProblem(tx: Tx, depotId: string, company: boolean): Promise<Result> {
  const depot = await tx.depot.findUnique({ where: { id: depotId }, select: { type: true } });
  if (company) return depot?.type === "office" ? null : "Choose the office the tool belongs to.";
  return depot?.type === "vehicle" ? null : "Choose the vehicle the tool is kept in.";
}

async function personProblem(tx: Tx, userId: string): Promise<Result> {
  const found = await tx.user.count({ where: { id: userId, active: true, email: { not: SYSTEM_USER_EMAIL } } });
  return found ? null : "Choose someone who is active in Manage Team.";
}

/** A blank number means the next one. */
export function addTool(input: {
  depotId: string;
  company: boolean;
  number: string | null;
  description: string;
  holderId: string | null;
  by: string;
}): Promise<Result> {
  const { depotId, company, by } = input;
  const description = input.description.trim();
  const holderId = company ? input.holderId : null;
  return oneAtATime(async (tx) => {
    if (!description) return "Enter a description.";
    const problem = (await placeProblem(tx, depotId, company)) ?? (holderId ? await personProblem(tx, holderId) : null);
    if (problem) return problem;

    let number = tidyNumber(input.number ?? "");
    if (!number) {
      const others = await tx.tool.findMany({ where: sharing(depotId, company), select: { number: true } });
      number = nextNumber(others.map((tool) => tool.number), company ? await getSetting("hub.companyToolPrefix", tx) : "");
    }
    const taken = await numberProblem(tx, number, { depotId, company });
    if (taken) return taken;

    await tx.tool.create({
      data: {
        depotId,
        company,
        number,
        description,
        ...(holderId ? { holderId, heldSince: new Date(), moves: { create: { holderId, movedById: by } } } : {}),
      },
    });
    return null;
  });
}

export function changeTool(toolId: string, input: { depotId: string; number: string; description: string }): Promise<Result> {
  const number = tidyNumber(input.number);
  const description = input.description.trim();
  return oneAtATime(async (tx) => {
    if (!number) return "Enter a number.";
    if (!description) return "Enter a description.";
    const tool = await tx.tool.findUnique({ where: { id: toolId } });
    if (!tool?.active) return GONE;
    const problem =
      (await placeProblem(tx, input.depotId, tool.company)) ??
      (await numberProblem(tx, number, { ...tool, depotId: input.depotId }));
    if (problem) return problem;
    await tx.tool.update({ where: { id: toolId }, data: { depotId: input.depotId, number, description } });
    return null;
  });
}

/** Takes a tool off the list, or puts it back. Who had it is kept. */
export function setToolActive(toolId: string, active: boolean): Promise<Result> {
  return oneAtATime(async (tx) => {
    const tool = await tx.tool.findUnique({ where: { id: toolId } });
    if (!tool) return GONE;
    const problem = active
      ? (await placeProblem(tx, tool.depotId, tool.company)) ?? (await numberProblem(tx, tool.number, tool))
      : null;
    if (problem) return problem;
    await tx.tool.update({ where: { id: toolId }, data: { active } });
    return null;
  });
}

/**
 * Signs a company tool out to someone, or back in (null). `from` is who had it
 * on the page the person was looking at: if that has changed they're told,
 * so a manager doesn't take it from someone without knowing.
 */
export function moveTool(
  toolId: string,
  to: string | null,
  by: { userId: string; manages: boolean; from?: string | null },
): Promise<Result> {
  return oneAtATime(async (tx) => {
    const tool = await tx.tool.findUnique({ where: { id: toolId }, include: { holder: { select: { fullName: true } } } });
    if (!tool?.active || !tool.company) return GONE;
    if (tool.holderId === to) return null;
    const problem = holdProblem({ holderId: tool.holderId, to, by: by.userId, manages: by.manages });
    const changed = by.from !== undefined && by.from !== tool.holderId;
    if (tool.holder && (problem === "taken" || changed)) return `${tool.holder.fullName} has just signed this tool out.`;
    if (problem) return "This tool isn't signed out to you.";
    if (changed) return "This tool has just been signed back in.";
    const unknown = to ? await personProblem(tx, to) : null;
    if (unknown) return unknown;
    await tx.tool.update({
      where: { id: toolId },
      data: { holderId: to, heldSince: to ? new Date() : null, moves: { create: { holderId: to, movedById: by.userId } } },
    });
    return null;
  });
}
