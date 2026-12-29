// The "work pack": one person's own visits in the offline window, with what
// they need to do each job. The phone keeps a copy so "My Visits" works with
// no signal (see .claude/offline-field-work-plan.md). Server-only.

import { prisma } from "./prisma";
import { workTitle } from "./time-work";
import { getSetting, type OfflineSettings } from "./settings";
import { addCalendarDays, businessDateString, startOfBusinessDay } from "./time";
import { WITH_TEAM, hasDate } from "./visits";

export type WorkPackVisit = {
  id: string;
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
    priority: string | null;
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
  // My time entry that's clocked in right now, if any. jobId is null for time
  // under a category; jobTitle is then the category.
  openEntry: { id: string; jobId: string | null; jobTitle: string; clockIn: string; resumeGeneral?: boolean } | null;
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

  const appointments = await prisma.appointment.findMany({
    where: { team: { some: { userId: user.userId } }, startTime: { lt: rangeEnd }, endTime: { gt: rangeStart } },
    orderBy: { startTime: "asc" },
    include: {
      ...WITH_TEAM,
      job: {
        include: {
          customer: true,
          property: { include: { contactProperties: { include: { contact: true } } } },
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
    include: { job: { select: { title: true } } },
  });

  const phone = (value: string | null) => (config.includePhones ? value : null);

  return {
    version: 1,
    userId: user.userId,
    userName: user.fullName,
    generatedAt: now.toISOString(),
    window: { from, to },
    refreshMinutes: config.refreshMinutes,
    openEntry: open
      ? {
          id: open.id,
          jobId: open.jobId,
          jobTitle: workTitle(open),
          clockIn: open.clockIn.toISOString(),
          resumeGeneral: open.resumeGeneral,
        }
      : null,
    visits: appointments.filter(hasDate).map((a) => {
      const { job } = a;
      return {
        id: a.id,
        start: a.startTime.toISOString(),
        end: a.endTime.toISOString(),
        anytime: a.allDay
          ? { first: businessDateString(a.startTime), last: businessDateString(a.endTime) }
          : null,
        instructions: a.instructions,
        status: a.status,
        job: {
          id: job.id,
          title: job.title,
          description: job.description,
          type: job.type,
          status: job.status,
          priority: job.priority,
        },
        customer: {
          name: job.customer.name,
          phone: phone(job.customer.phone),
          email: job.customer.email,
        },
        property: {
          label: job.property.label,
          address: job.property.address,
          accessNotes: job.property.accessNotes,
        },
        contacts: job.property.contactProperties.map(({ contact }) => ({
          name: contact.name,
          role: contact.role,
          phone: phone(contact.phone),
          email: contact.email,
        })),
        team: a.team.map((member) => member.user.fullName),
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
    }),
  };
}
