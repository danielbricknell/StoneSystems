import { SYSTEM_USER_EMAIL } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { businessDateString, toBusinessDateTimeInput } from "@/lib/time";
import { hasDate, usualHours, type AnyVisitTimes } from "@/lib/visits";
import type { AssessmentValues } from "./RequestForm";

/** What the assessment part of the request form needs, and what it starts out as. */
export async function assessmentFormData(
  assessment: (AnyVisitTimes & { instructions: string | null; team: { userId: string }[] }) | null = null,
) {
  const userIds = assessment?.team.map((member) => member.userId) ?? [];
  const [team, settings] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ active: true, email: { not: SYSTEM_USER_EMAIL } }, { id: { in: userIds } }] },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true },
    }),
    getSetting("schedule.view"),
  ]);
  const usual = usualHours(settings);
  // An Anytime one has only dates; given a time later, it starts from the usual ones.
  const input = (date: Date, time: string) =>
    assessment?.allDay ? `${businessDateString(date)}T${time}` : toBusinessDateTimeInput(date);
  const values: AssessmentValues | null = assessment && {
    start: hasDate(assessment) ? input(assessment.startTime, usual.start) : "",
    end: hasDate(assessment) ? input(assessment.endTime, usual.end) : "",
    anytime: assessment.allDay,
    instructions: assessment.instructions ?? "",
    userIds,
  };
  return { team, usual, values };
}
