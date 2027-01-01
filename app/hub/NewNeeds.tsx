import type { Need } from "@prisma/client";
import { sortNeeds, URGENCY_LABELS } from "@/lib/needs";
import { ActionButton } from "./ActionButton";
import { markOrdered, seeNeeds } from "./need-actions";

const MOST = 5; // the rest are in Team Needs

/** For managers: what was asked for since they last looked. */
export function NewNeeds({ needs }: { needs: (Need & { requestedBy: { fullName: string }; depot: { name: string } | null })[] }) {
  const newest = new Date(Math.max(...needs.map((need) => need.createdAt.getTime()))).toISOString();
  return (
    <section className="card new-needs" aria-label="New requests from the team">
      <p className="section-title">{needs.length === 1 ? "New request from the team" : `${needs.length} new requests from the team`}</p>
      <ul className="tool-list">
        {sortNeeds(needs).slice(0, MOST).map((need) => (
          <li key={need.id}>
            <span className="tool-what">
              {need.what}
              <span className="meta">
                {[
                  need.requestedBy.fullName,
                  need.restock && need.depot?.name,
                  need.quantity && `Qty ${need.quantity}`,
                  need.urgency !== "urgent" && URGENCY_LABELS[need.urgency],
                  need.notes,
                ].filter(Boolean).join(" · ")}
              </span>
            </span>
            {need.urgency === "urgent" && <span className="badge badge-danger">Urgent</span>}
            <ActionButton action={markOrdered.bind(null, need.id)} label="Mark ordered" secondary />
          </li>
        ))}
      </ul>
      {needs.length > MOST && <p className="meta">And {needs.length - MOST} more in Team Needs.</p>}
      <div className="button-row">
        <form action={seeNeeds.bind(null, newest, true)}>
          <button type="submit" className="btn">
            See Team Needs
          </button>
        </form>
        <form action={seeNeeds.bind(null, newest, false)}>
          <button type="submit" className="btn btn-secondary">
            Dismiss
          </button>
        </form>
      </div>
    </section>
  );
}
