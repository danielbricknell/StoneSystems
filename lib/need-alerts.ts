// The email managers get about something urgent (Employee Hub). Server-only.

import { randomUUID } from "node:crypto";
import { SYSTEM_USER_EMAIL } from "./constants";
import { sendEmail } from "./email";
import { fillText, parseAddresses } from "./email-rules";
import { requestLines } from "./needs";
import { isOn, readPermissions } from "./permission-rules";
import { prisma } from "./prisma";
import { getSetting } from "./settings";

/** Everyone who manages the hub, whether or not they get the emails. */
export async function hubManagers(): Promise<{ id: string; fullName: string; email: string; reachable: boolean }[]> {
  const people = await prisma.user.findMany({
    where: { active: true, email: { not: SYSTEM_USER_EMAIL } },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, email: true, isAdmin: true, permissions: true },
  });
  return people
    .filter((person) => isOn({ admin: person.isAdmin, permissions: readPermissions(person.permissions) }, "hub"))
    .map(({ id, fullName, email }) => ({ id, fullName, email, reachable: !!parseAddresses(email)?.length }));
}

/**
 * One email about the urgent ones among these new requests, all from the same
 * person. The requests are already saved, so a failure is only kept with them,
 * for Team Needs to show.
 */
export async function emailUrgentNeeds(needIds: string[], siteUrl: string): Promise<void> {
  try {
    const needs = await prisma.need.findMany({
      where: { id: { in: needIds }, urgency: "urgent" },
      orderBy: { what: "asc" },
      include: { requestedBy: true, depot: { select: { name: true } } },
    });
    const from = needs[0]?.requestedBy;
    if (!from) return;
    const [managers, skip, sending, text] = await Promise.all([
      hubManagers(),
      getSetting("hub.urgentEmailSkip"),
      getSetting("email.sending"),
      getSetting("email.urgentNeed"),
    ]);
    const wanted = managers.filter(({ id }) => id !== from.id && !skip.includes(id)).flatMap(({ email }) => parseAddresses(email) ?? []);
    if (wanted.length === 0) return;
    // One person who isn't a test address shouldn't keep it from those who are.
    const tests = new Set(sending.testAddresses.map((address) => address.toLowerCase()));
    const testing = sending.mode === "test" ? wanted.filter((address) => tests.has(address.toLowerCase())) : [];

    const values = { REQUESTED_BY: from.fullName, REQUESTS: needs.map(requestLines).join("\n\n") };
    await sendEmail({
      id: randomUUID(),
      kind: "urgent_need",
      needIds: needs.map((need) => need.id),
      to: testing.length > 0 ? testing : wanted,
      replyTo: parseAddresses(from.email)?.[0] ?? null,
      subject: fillText(text.subject, values).replace(/\s+/g, " ").trim().slice(0, 200),
      heading: fillText(text.heading ?? "", values),
      message: fillText(text.message, values),
      button: { label: "Open Team Needs", url: `${siteUrl}/hub/team-needs` },
    });
  } catch (err) {
    console.error("Email about an urgent request:", err);
  }
}
