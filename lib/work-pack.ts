// The "work pack": one person's own visits in the offline window, with what
// they need to do each job. The phone keeps a copy so "My Visits" works with
// no signal (see .claude/offline-field-work-plan.md). Server-only.

import { prisma } from "./prisma";
import { loadAccess } from "./load-access";
import { allows, isOn } from "./permission-rules";
import { WITH_WORK, requestTitle, workTitle } from "./time-work";
import { getSetting, type OfflineSettings } from "./settings";
import { addCalendarDays, businessDateString, startOfBusinessDay } from "./time";
import { WITH_TEAM, hasDate } from "./visits";
import { assessmentStatus } from "./work-status";

export type WorkPackVisit = {
  id: string;
  // An assessment: `job` then holds the request, and there are no lines, notes or photos.
  kind?: "assessment";
  start: string; // ISO instant
  end: string;
  // No set time: these Eastern dates instead (so a phone in another time zone
  // shows the right day). Missing in copies saved by older versions.
  anytime?: { first: string; last: string } | null;
  instructions?: string | null; // for this visit; the job has its own
  status: string;
  job: {
    id: string;
    title: string;
    description: string | null;
    type: string;
    status: string;
  };
  customer: { name: string; phone: string | null; email: string | null };
  property: { label: string | null; address: string | null; accessNotes: string | null };
  contacts: { name: string; role: string | null; phone: string | null; email: string | null }[];
  team: string[]; // everyone on this visit, incl. me
  lineItems: { description: string; quantity: string }[];
  notes: { body: string; author: string; createdAt: string }[];
  // Photos on the job (they open only with signal; not kept on the phone).
  photos: { url: string; category: string | null; author: string; createdAt: string }[];
};

export type WorkPack = {
  version: 1;
  userId: string;
  userName: string;
  generatedAt: string;
  window: { from: string; to: string }; // Eastern calendar dates, inclusive
  refreshMinutes: number;
  keepOffline?: boolean; // set by the endpoint
  // Missing in copies saved by older versions: yes.
  canTrackTime?: boolean;
  canEditTime?: boolean;
  // My time entry that's clocked in right now, if any. Without a job it's on a
  // request, or under a category; jobTitle is then the request's title or the category.
  openEntry: { id: string; jobId: string | null; requestId?: string | null; jobTitle: string; clockIn: string; resumeGeneral?: boolean } | null;
  visits: WorkPackVisit[];
};

export async function buildWorkPack(
  user: { userId: string; fullName: string },
  settings?: OfflineSettings,
  now: Date = new Date(),
): Promise<WorkPack> {
  const config = settings ?? (await getSetting("offline.fieldWork"));
  const today = businessDateString(now);
  const from = addCalendarDays(today, -config.daysBack);
  const to = addCalendarDays(today, config.daysAhead);
  const rangeStart = startOfBusinessDay(from);
  const rangeEnd = startOfBusinessDay(addCalendarDays(to, 1));

  const mine = { team: { some: { userId: user.userId } }, startTime: { lt: rangeEnd }, endTime: { gt: rangeStart } };
  const withContacts = { include: { contactProperties: { include: { contact: true } } } };
  const assessments = await prisma.assessment.findMany({
    where: mine,
    include: { ...WITH_TEAM, request: { include: { matchedCustomer: true, property: withContacts } } },
  });
  const appointments = await prisma.appointment.findMany({
    where: mine,
    orderBy: { startTime: "asc" },
    include: {
      ...WITH_TEAM,
      job: {
        include: {
          customer: true,
          property: withContacts,
          lineItems: { orderBy: { createdAt: "asc" } },
          notes: { orderBy: { createdAt: "desc" }, include: { user: { select: { fullName: true } } } },
          attachments: { orderBy: { createdAt: "desc" }, include: { uploader: { select: { fullName: true } } } },
        },
      },
    },
  });

  const open = await prisma.timeEntry.findFirst({
    where: { userId: user.userId, clockOut: null },
    orderBy: { clockIn: "desc" },
    include: WITH_WORK,
  });

  const access = await loadAccess(user.userId);
  const fullInfo = allows(access, "customers", "view");
  const phone = (value: string | null) => (config.includePhones && fullInfo ? value : null);
  const email = (value: string | null) => (fullInfo ? value : null);

  type Dated = { id: string; startTime: Date; endTime: Date; allDay: boolean; instructions: string | null; team: { user: { fullName: string } }[] };
  const booking = (a: Dated) => ({
    id: a.id,
    start: a.startTime.toISOString(),
    end: a.endTime.toISOString(),
    anytime: a.allDay ? { first: businessDateString(a.startTime), last: businessDateString(a.endTime) } : null,
    instructions: a.instructions,
    team: a.team.map((member) => member.user.fullName),
  });
  type Contacts = { contact: { name: string; role: string | null; phone: string | null; email: string | null } }[];
  const contactsOf = (contacts: Contacts) =>
    contacts.map(({ contact }) => ({
      name: contact.name,
      role: contact.role,
      phone: phone(contact.phone),
      email: email(contact.email),
    }));

  const requestVisits = assessments.filter(hasDate).map((a): WorkPackVisit => {
    const { request } = a;
    const customer = request.matchedCustomer;
    return {
      ...booking(a),
      kind: "assessment",
      status: assessmentStatus(a),
      job: { id: request.id, title: requestTitle(request), description: request.description, type: "assessment", status: request.status },
      customer: {
        name: customer?.name ?? request.customerName ?? "No name",
        phone: phone(customer?.phone ?? request.customerPhone),
        email: email(customer?.email ?? request.customerEmail),
      },
      property: {
        label: request.property?.label ?? null,
        address: request.property?.address ?? request.propertyAddress,
        accessNotes: request.property?.accessNotes ?? null,
      },
      contacts: contactsOf(request.property?.contactProperties ?? []),
      lineItems: [],
      notes: [],
      photos: [],
    };
  });

  return {
    version: 1,
    userId: user.userId,
    userName: user.fullName,
    generatedAt: now.toISOString(),
    window: { from, to },
    refreshMinutes: config.refreshMinutes,
    canTrackTime: allows(access, "time", "own_timers"),
    canEditTime: allows(access, "time", "own"),
    openEntry: open
      ? {
          id: open.id,
          jobId: open.jobId,
          requestId: open.requestId,
          jobTitle: workTitle(open),
          clockIn: open.clockIn.toISOString(),
          resumeGeneral: open.resumeGeneral && allows(access, "time", "own_timers"),
        }
      : null,
    // Nothing for who can't open My Visits.
    visits: !isOn(access, "visits") ? [] : appointments.filter(hasDate).map((a): WorkPackVisit => {
      const { job } = a;
      return {
        ...booking(a),
        status: a.status,
        job: {
          id: job.id,
          title: job.title,
          description: job.description,
          type: job.type,
          status: job.status,
        },
        customer: {
          name: job.customer.name,
          phone: phone(job.customer.phone),
          email: email(job.customer.email),
        },
        property: {
          label: job.property.label,
          address: job.property.address,
          accessNotes: job.property.accessNotes,
        },
        contacts: contactsOf(job.property.contactProperties),
        lineItems: job.lineItems.map((li) => ({
          description: li.description,
          quantity: li.quantity.toString(),
        })),
        photos: job.attachments
          .filter((f) => /\.(jpe?g|png|gif|webp|heic)$/i.test(f.fileUrl))
          .map((f) => ({
            url: f.fileUrl,
            category: f.category,
            author: f.uploader.fullName,
            createdAt: f.createdAt.toISOString(),
          })),
        notes: job.notes.map((n) => ({
          body: n.body,
          author: n.user.fullName,
          createdAt: n.createdAt.toISOString(),
        })),
      };
    })
      .concat(requestVisits)
      .sort((a, b) => a.start.localeCompare(b.start)),
  };
}
