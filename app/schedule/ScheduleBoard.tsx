"use client";

import Link from "next/link";
import { useState, useTransition, type DragEvent } from "react";
import { bookJob, moveVisit, scheduleVisit, unscheduleVisit, type DropResult, type DropTarget } from "./actions";

export type BoardDay = { key: string; href: string; label: string; title: string; isToday: boolean; isWeekend: boolean };
export type BoardGroup = { id: string; name: string; people: { id: string; name: string }[] };
export type BoardVisit = {
  kind: "visit" | "assessment";
  id: string;
  href: string;
  userIds: string[]; // everyone on it; nobody: "Unassigned"
  team: string; // their names
  days: string[]; // every shown day it covers
  time: string; // "8:00 AM – 10:00 AM" or "Anytime"
  anytime: boolean;
  title: string;
  customer: string;
  state: "open" | "late" | "done";
  // Minutes after midnight on the shown day (Day view only).
  from: number;
  to: number;
};
// In the side panel: a visit or assessment without a date, or a job without a visit.
export type BoardUnscheduled = { kind: "visit" | "assessment" | "job"; id: string; href: string; title: string; customer: string; note: string };

type Dragged =
  | { on: "calendar"; kind: "visit" | "assessment"; id: string; from: { userId: string | null; day: string }; grab: number }
  | { on: "panel"; kind: "visit" | "assessment" | "job"; id: string };

const SNAP_MINUTES = 15; // dropping on the timeline lands on a quarter hour

function hourLabel(hour: number) {
  const h = hour % 24;
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

// Overlapping visits go on separate lines so none is hidden.
function withLanes(visits: BoardVisit[]) {
  const laneEnds: number[] = [];
  const placed = [...visits]
    .sort((a, b) => a.from - b.from || a.to - b.to)
    .map((visit) => {
      let lane = laneEnds.findIndex((end) => end <= visit.from);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = visit.to;
      return { visit, lane };
    });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

const UNASSIGNED = { id: null, name: "Unassigned" };

// People down the left, grouped by depot, and days (or hours) across the top,
// in every view: the gap in Jobber's week and month views that this app was
// asked to close. A visit is in the row of everyone on it. It can be dragged to another person, day or time, and
// unscheduled visits and jobs dragged on from the side, and back off again.
export function ScheduleBoard({
  view,
  days,
  hours,
  groups,
  showUnassigned,
  visits,
  unscheduled,
  canEdit,
}: {
  view: "day" | "week" | "month";
  days: BoardDay[];
  hours: { start: number; end: number };
  groups: BoardGroup[];
  showUnassigned: boolean;
  visits: BoardVisit[];
  unscheduled: BoardUnscheduled[] | null; // null: panel closed
  canEdit: boolean;
}) {
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [result, setResult] = useState<DropResult | null>(null);
  const [pending, startTransition] = useTransition();

  const firstMinute = hours.start * 60;
  const span = (hours.end - hours.start) * 60;

  function pickUp(event: DragEvent<HTMLElement>, item: Dragged) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", item.id);
    setDragged(item);
  }

  // Without a target: dropped on the unscheduled panel.
  function drop(target: DropTarget | null) {
    const item = dragged;
    setDragged(null);
    setOver(null);
    if (!item || (!target && item.on !== "calendar")) return;
    startTransition(async () => {
      try {
        setResult(
          item.on === "calendar"
            ? target
              ? await moveVisit({ kind: item.kind, id: item.id }, item.from, target)
              : await unscheduleVisit({ kind: item.kind, id: item.id })
            : item.kind === "job"
              ? await bookJob(item.id, target!)
              : await scheduleVisit({ kind: item.kind, id: item.id }, target!),
        );
      } catch {
        setResult({ ok: false, message: "That didn't save. Check your connection and try again." });
      }
    });
  }

  function dropZone(key: string, target: (event: DragEvent<HTMLElement>) => DropTarget | null) {
    if (!canEdit) return {};
    return {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!dragged) return;
        event.preventDefault();
        if (over !== key) setOver(key);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        drop(target(event));
      },
    };
  }

  function minutesAt(event: DragEvent<HTMLElement>): number {
    const rect = event.currentTarget.getBoundingClientRect();
    const grab = dragged?.on === "calendar" ? dragged.grab : 0;
    const raw = firstMinute + ((event.clientX - rect.left) / rect.width) * span - grab;
    const snapped = Math.round(raw / SNAP_MINUTES) * SNAP_MINUTES;
    return Math.min(Math.max(snapped, 0), 24 * 60 - SNAP_MINUTES);
  }

  function chip(visit: BoardVisit, userId: string | null, day: string, style?: React.CSSProperties) {
    return (
      <Link
        key={visit.id}
        href={visit.href}
        className={`visit-chip visit-chip-${visit.state}${visit.kind === "assessment" ? " visit-chip-assessment" : ""}`}
        style={style}
        title={`${visit.kind === "assessment" ? "Assessment\n" : ""}${visit.time}\n${visit.title}\n${visit.customer}\n${visit.team}`}
        draggable={canEdit}
        onDragStart={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const grab = ((event.clientX - rect.left) / rect.width) * (visit.to - visit.from);
          pickUp(event, { on: "calendar", kind: visit.kind, id: visit.id, from: { userId, day }, grab: view === "day" ? grab : 0 });
        }}
        onDragEnd={() => {
          setDragged(null);
          setOver(null);
        }}
      >
        {view !== "month" && <span className="visit-chip-time">{visit.time}</span>}
        <span className="visit-chip-title">{visit.customer}</span>
        {visit.kind === "assessment" &&
          (view === "month" ? (
            <span className="visually-hidden">Assessment</span>
          ) : (
            <span className="visit-chip-sub">Assessment</span>
          ))}
        {view !== "month" && <span className="visit-chip-sub">{visit.title}</span>}
        {view === "week" && visit.userIds.length > 1 && (
          <span className="visit-chip-sub">{visit.userIds.length} people</span>
        )}
        {visit.state !== "open" && (
          <span className="visually-hidden">{visit.state === "late" ? "Overdue" : "Completed"}</span>
        )}
      </Link>
    );
  }

  function row(person: { id: string | null; name: string }) {
    const rowKey = person.id ?? "unassigned";
    const theirs = visits.filter((visit) =>
      person.id ? visit.userIds.includes(person.id) : visit.userIds.length === 0,
    );
    if (view === "day") {
      const day = days[0].key;
      const { placed, lanes } = withLanes(theirs);
      return (
        <tr key={rowKey}>
          <th scope="row" className="schedule-person">
            {person.name}
          </th>
          <td
            className={`schedule-timeline${over === rowKey ? " drop-target" : ""}`}
            style={{
              height: `${lanes * 62 + 8}px`,
              backgroundSize: `${100 / (hours.end - hours.start)}% 100%`,
            }}
            {...dropZone(rowKey, (event) => ({ userId: person.id, day, minutes: minutesAt(event) }))}
          >
            {placed.map(({ visit, lane }) =>
              chip(visit, person.id, day, {
                left: `${((visit.from - firstMinute) / span) * 100}%`,
                width: `${((visit.to - visit.from) / span) * 100}%`,
                top: `${lane * 62 + 4}px`,
              }),
            )}
          </td>
        </tr>
      );
    }
    return (
      <tr key={rowKey}>
        <th scope="row" className="schedule-person">
          {person.name}
        </th>
        {days.map((day) => {
          const key = `${rowKey}:${day.key}`;
          return (
            <td
              key={day.key}
              className={`${day.isToday ? "is-today" : ""}${day.isWeekend ? " is-weekend" : ""}${
                over === key ? " drop-target" : ""
              }`}
              {...dropZone(key, () => ({ userId: person.id, day: day.key }))}
            >
              {theirs
                .filter((visit) => visit.days.includes(day.key))
                .map((visit) => chip(visit, person.id, day.key))}
            </td>
          );
        })}
      </tr>
    );
  }

  const columns = view === "day" ? 2 : days.length + 1;

  return (
    <div className={unscheduled ? "schedule-layout with-panel" : "schedule-layout"}>
      <div className="schedule-main">
        {(result || pending) && (
          <p className={`notice ${result && !result.ok && !pending ? "notice-danger" : "notice-info"}`} role="status">
            {pending ? "Saving…" : result!.message}
          </p>
        )}
        <div className="schedule-scroll" aria-busy={pending}>
          <table className={`schedule-table schedule-${view}`}>
            <thead>
              <tr>
                <th className="schedule-person">Team</th>
                {view === "day" ? (
                  <th className="schedule-hours">
                    <div className="hour-labels">
                      {Array.from({ length: hours.end - hours.start }, (_, i) => (
                        <span key={i}>{hourLabel(hours.start + i)}</span>
                      ))}
                    </div>
                  </th>
                ) : (
                  days.map((day) => (
                    <th
                      key={day.key}
                      title={day.title}
                      className={`${day.isToday ? "is-today" : ""}${day.isWeekend ? " is-weekend" : ""}`}
                      aria-current={day.isToday ? "date" : undefined}
                    >
                      <Link href={day.href} className="day-link">
                        {day.label}
                      </Link>
                    </th>
                  ))
                )}
              </tr>
            </thead>
            {showUnassigned && <tbody>{row(UNASSIGNED)}</tbody>}
            {groups.map((group) => (
              <tbody key={group.id}>
                <tr className="schedule-group">
                  <th colSpan={columns} scope="colgroup">
                    <span>{group.name}</span>
                  </th>
                </tr>
                {group.people.map(row)}
              </tbody>
            ))}
          </table>
        </div>
      </div>

      {unscheduled && (
        <aside
          className={`unscheduled-panel card${over === "unscheduled" && dragged?.on === "calendar" ? " drop-target" : ""}`}
          aria-label="Unscheduled"
          {...dropZone("unscheduled", () => null)}
        >
          <p className="section-title">Unscheduled</p>
          {canEdit && (
            <p className="meta">Drag one onto someone&apos;s day, or open it. Drag a visit here to take its date off.</p>
          )}
          {unscheduled.length === 0 ? (
            <p className="empty">Nothing is waiting for a date.</p>
          ) : (
            <>
              <ul>
                {unscheduled.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      className="unscheduled-job"
                      draggable={canEdit}
                      onDragStart={(event) => pickUp(event, { on: "panel", kind: item.kind, id: item.id })}
                      onDragEnd={() => {
                        setDragged(null);
                        setOver(null);
                      }}
                    >
                      <strong>{item.customer}</strong>
                      <span>{item.title}</span>
                      {item.note && <span className="meta">{item.note}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
