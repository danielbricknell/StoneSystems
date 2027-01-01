import type { Need, SentEmail } from "@prisma/client";
import { STATUS_BADGES, STATUS_LABELS, URGENCY_LABELS, isOpen } from "@/lib/needs";
import { formatDateTime, formatShortDate } from "@/lib/time";
import { cancelMine, changeStatus, removeNeed, saveReply } from "./need-actions";
import { ConfirmNeed, NeedReply, NeedStatus } from "./NeedControls";

type Person = { fullName: string };
export type NeedWithPeople = Need & { requestedBy: Person; statusBy: Person | null; repliedBy: Person | null; depot: { name: string } | null; alertEmail: SentEmail | null };
export const WITH_PEOPLE = { requestedBy: true, statusBy: true, repliedBy: true, depot: true, alertEmail: true } as const;

/** Something asked for, as its owner sees it, or with a manager's controls (`team`). */
export function NeedItem({ need, me, team = false }: { need: NeedWithPeople; me: string; team?: boolean }) {
  const name = (id: string | null, person: Person | null) => (id === me ? "you" : person?.fullName);
  const about = [
    team && `For ${name(need.requestedById, need.requestedBy)}`,
    need.restock ? `Truck restock${need.depot ? `, ${need.depot.name}` : ""}` : need.type,
    need.quantity && `Qty ${need.quantity}`,
    URGENCY_LABELS[need.urgency],
    `Asked ${formatShortDate(need.createdAt)}`,
  ];
  return (
    <li className={need.urgency === "urgent" && isOpen(need.status) ? "is-low" : undefined}>
      <div className="tool-what">
        {need.what} <span className={STATUS_BADGES[need.status]}>{STATUS_LABELS[need.status]}</span>
        <span className="meta">{about.filter(Boolean).join(" · ")}</span>
        {need.notes && <span className="need-text">{need.notes}</span>}
        {need.reply && (
          <span className="need-text need-reply">
            <strong>{need.repliedById === me ? "You" : need.repliedBy?.fullName}:</strong> {need.reply}
          </span>
        )}
        {team && need.alertEmail && isOpen(need.status) && (
          <span className="meta">
            {need.alertEmail.status === "sent"
              ? `Emailed to ${need.alertEmail.to.join(", ")}`
              : `Email to managers: ${need.alertEmail.error ?? "it isn't certain that it was sent."}`}
          </span>
        )}
        {need.statusAt && (
          <span className="meta">
            {STATUS_LABELS[need.status]} by {name(need.statusById, need.statusBy)}, {formatDateTime(need.statusAt)}
          </span>
        )}
      </div>
      {team ? (
        <>
          <NeedStatus action={changeStatus.bind(null, need.id)} status={need.status} what={need.what} />
          <NeedReply action={saveReply.bind(null, need.id)} reply={need.reply} />
          <ConfirmNeed action={removeNeed.bind(null, need.id)} label="Delete" question="Delete this request?" />
        </>
      ) : (
        need.status === "requested" && <ConfirmNeed action={cancelMine.bind(null, need.id)} label="Cancel request" question="Cancel this request?" />
      )}
    </li>
  );
}
