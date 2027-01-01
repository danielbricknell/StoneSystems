import { cache } from "react";
import { redirect } from "next/navigation";
import { loadAccess } from "./load-access";
import { requireSession, type SessionPayload } from "./auth";
import { allows, isOn, type Access, type Area, type Level, type Switch } from "./permission-rules";

// Always read from the database, so a change in Manage Team counts from that
// person's next click. Looked up once per request, however often it's asked.
export const getAccess = cache(loadAccess);

export async function can<A extends Area>(userId: string, area: A, level: Level<A>): Promise<boolean> {
  return allows(await getAccess(userId), area, level);
}

export async function has(userId: string, name: Switch): Promise<boolean> {
  return isOn(await getAccess(userId), name);
}

type Check = (access: Access) => boolean;

/** For actions: stops with an error. */
export async function requireAccess(check: Check): Promise<SessionPayload> {
  const session = await requireSession();
  if (!check(await getAccess(session.userId))) throw new Error("You don't have permission to do that.");
  return session;
}

/** For pages: goes somewhere they may be instead. */
export async function pageAccess(check: Check, redirectTo = "/"): Promise<SessionPayload> {
  const session = await requireSession();
  if (!check(await getAccess(session.userId))) redirect(redirectTo);
  return session;
}

export const requireLevel = <A extends Area>(area: A, level: Level<A>) => requireAccess((a) => allows(a, area, level));
export const requireOn = (name: Switch) => requireAccess((a) => isOn(a, name));
export const requireAdmin = () => requireAccess((a) => a.admin);
export const pageLevel = <A extends Area>(area: A, level: Level<A>, to?: string) => pageAccess((a) => allows(a, area, level), to);
export const pageOn = (name: Switch, to?: string) => pageAccess((a) => isOn(a, name), to);
export const pageAdmin = (to?: string) => pageAccess((a) => a.admin, to);
