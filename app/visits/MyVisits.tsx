"use client";

import Link from "next/link";
import { LiveTimer } from "@/components/LiveTimer";
import { useCallback, useEffect, useState } from "react";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { jobTypeLabel, visitStatusLabel } from "@/lib/work-status";
import {
  discardChange,
  loadOutbox,
  loadPhoto,
  type PhotoChange,
  queuePhoto,
  loadWorkPack,
  OUTBOX_EVENT,
  type OutboxItem,
  queueChange,
  refreshWorkPack,
  syncOutbox,
  WORK_PACK_EVENT,
} from "@/lib/offline-store";
import { isGeneralTimer, openTimer, stopChange, type OpenTimer } from "@/lib/open-timer";
import { editStartHref } from "@/lib/time-back";
import { GENERAL } from "@/lib/time-work";
import type { WorkPack, WorkPackVisit } from "@/lib/work-pack";

// Times here use the device's own time zone (the offline-mode exception to
// the Eastern-time rule in CLAUDE.md), so they match the phone's clock.
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function localDayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayHeading(date: Date) {
  const today = new Date();
  const offset = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + days);
    return localDayKey(d);
  };
  const key = localDayKey(date);
  const label = dayFormat.format(date);
  if (key === offset(0)) return `Today · ${label}`;
  if (key === offset(1)) return `Tomorrow · ${label}`;
  if (key === offset(-1)) return `Yesterday · ${label}`;
  return label;
}

// The day a visit starts: for one with no set time, the date it was given.
function visitDay(visit: WorkPackVisit, which: "first" | "last" = "first") {
  if (!visit.anytime) return new Date(which === "first" ? visit.start : visit.end);
  const [year, month, day] = visit.anytime[which].split("-").map(Number);
  return new Date(year!, month! - 1, day);
}

/** Whether the timer is on this visit's job, or on this assessment's request. */
function timerIsOn(timer: OpenTimer | null, visit: WorkPackVisit) {
  return timer !== null && (visit.kind === "assessment" ? timer.requestId : timer.jobId) === visit.job.id;
}

/** Everyone else on the visit. */
function othersOn(visit: WorkPackVisit, me: string) {
  const mine = visit.team.indexOf(me);
  return visit.team.filter((_, i) => i !== mine);
}

function timeRange(visit: WorkPackVisit) {
  if (visit.anytime) {
    const { first, last } = visit.anytime;
    return first === last ? "Anytime" : `Until ${dayFormat.format(visitDay(visit, "last"))} · Anytime`;
  }
  return `${timeFormat.format(new Date(visit.start))} – ${timeFormat.format(new Date(visit.end))}`;
}

function mapsUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

function useOutbox(userId: string | undefined) {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    loadOutbox().then(setItems);
    const onChange = (event: Event) => setItems((event as CustomEvent<OutboxItem[]>).detail);
    window.addEventListener(OUTBOX_EVENT, onChange);
    return () => window.removeEventListener(OUTBOX_EVENT, onChange);
  }, []);
  // Only this person's own changes are shown (and sent).
  return items.filter((item) => item.userId === userId);
}

function useVisitHash() {
  const [visitId, setVisitId] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setVisitId(window.location.hash.slice(1) || null);
    // "?open=" is how other pages link to a visit: a "#" is lost in a redirect.
    const open = new URLSearchParams(window.location.search).get("open");
    if (open) window.history.replaceState(null, "", `/visits#${open}`);
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return visitId;
}

export function MyVisits() {
  const online = useOnline();
  const visitId = useVisitHash();
  const [pack, setPack] = useState<WorkPack | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Online, but the server couldn't be reached (or answered with an error).
  const [unreachable, setUnreachable] = useState(false);
  const outbox = useOutbox(pack?.userId);
  const waiting = outbox.filter((item) => !item.error);
  const failed = outbox.filter((item) => item.error);

  const refresh = useCallback(async (force: boolean) => {
    setRefreshing(true);
    await syncOutbox();
    const result = await refreshWorkPack({ force });
    setRefreshing(false);
    if (result.status === "ok") {
      setPack(result.pack);
      setUnreachable(false);
    } else if (result.status === "failed") {
      setUnreachable(true);
    } else if (result.status === "signed-out") {
      window.location.href = "/login";
    }
  }, []);

  useEffect(() => {
    loadWorkPack().then((stored) => {
      if (stored) setPack(stored);
      setLoaded(true);
      // Landing straight on a visit can mean its timer was just edited: get a new copy.
      refresh(window.location.hash !== "");
    });
    const onPack = (event: Event) => {
      const detail = (event as CustomEvent<WorkPack | null>).detail;
      if (detail) setPack(detail);
    };
    window.addEventListener(WORK_PACK_EVENT, onPack);
    return () => window.removeEventListener(WORK_PACK_EVENT, onPack);
  }, [refresh]);

  // Jump to the top when opening or leaving a visit.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [visitId]);

  const visit = visitId ? pack?.visits.find((v) => v.id === visitId) : undefined;

  const usingSavedCopy = !online || unreachable;
  const status = (
    <div className={`visits-status${usingSavedCopy ? " visits-status-offline" : ""}`} role="status">
      {usingSavedCopy ? (
        <span>
          <strong>{online ? "Can't reach Stone Systems right now." : "You're offline."}</strong>{" "}
          {pack
            ? `Showing the copy saved on this device at ${dateTimeFormat.format(new Date(pack.generatedAt))}.`
            : ""}
        </span>
      ) : (
        <span>{pack ? `Updated ${timeFormat.format(new Date(pack.generatedAt))}` : "Loading…"}</span>
      )}
      {waiting.length > 0 && (
        <span className="visits-waiting">
          {waiting.length} {waiting.length === 1 ? "change" : "changes"} waiting to sync
        </span>
      )}
      {online && (
        <button type="button" className="btn btn-secondary btn-small" onClick={() => refresh(true)} disabled={refreshing}>
          {refreshing ? "Syncing…" : waiting.length > 0 ? "Sync now" : "Refresh"}
        </button>
      )}
    </div>
  );

  const problems = failed.length > 0 && (
    <div className="notice notice-danger visits-failed" role="alert">
      <p>
        <strong>
          {failed.length} {failed.length === 1 ? "change" : "changes"} couldn&apos;t be saved.
        </strong>{" "}
        Tell the office if it matters, then discard.
      </p>
      <ul>
        {failed.map((item) => (
          <li key={item.id}>
            {describeChange(item, pack)} — {item.error}{" "}
            <button type="button" className="btn btn-secondary btn-small" onClick={() => discardChange(item.id)}>
              Discard
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  if (!loaded) return null;

  if (!pack) {
    return (
      <>
        <div className="page-header">
          <h1>My Visits</h1>
        </div>
        {status}
        {usingSavedCopy && (
          <p className="empty">
            Your visits aren&apos;t saved on this device yet. Open My Visits once while you have signal.
          </p>
        )}
      </>
    );
  }

  if (visitId) {
    return visit ? (
      <VisitDetail
        visit={visit}
        online={!usingSavedCopy}
        status={
          <>
            {status}
            {problems}
          </>
        }
        timer={openTimer(pack, outbox)}
        outbox={outbox}
        userName={pack.userName}
        canTrackTime={pack.canTrackTime !== false}
        canEditTime={pack.canEditTime !== false}
      />
    ) : (
      <>
        <a href="#" className="visits-back">
          ← My Visits
        </a>
        {status}
        <p className="empty">This visit isn&apos;t in your saved visits any more.</p>
      </>
    );
  }

  // Jobber's schedule list shows the running time on the visit being timed.
  const runningTimer = openTimer(pack, outbox);

  const groups: { key: string; heading: string; visits: WorkPackVisit[] }[] = [];
  for (const v of pack.visits) {
    const start = visitDay(v);
    const key = localDayKey(start);
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, heading: dayHeading(start), visits: [] };
      groups.push(group);
    }
    group.visits.push(v);
  }

  return (
    <>
      <div className="page-header">
        <h1>My Visits</h1>
        {/* While I'm on the clock, the bar at the top has Clock Out. */}
        {!runningTimer && pack.canTrackTime !== false && <ClockInGeneral />}
      </div>
      {status}
      {problems}
      {groups.length === 0 ? (
        <p className="empty">No visits for you between yesterday and the next few days.</p>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="visits-day">
            <h2 className="visits-day-heading">{group.heading}</h2>
            <ul className="visits-list">
              {group.visits.map((v) => (
                <li key={v.id}>
                  <a href={`#${v.id}`} className="visit-card">
                    <span className="visit-card-time">
                      {v.anytime ? (
                        <span>Anytime</span>
                      ) : (
                        <>
                          <span>{timeFormat.format(new Date(v.start))}</span>
                          <span className="meta">{timeFormat.format(new Date(v.end))}</span>
                        </>
                      )}
                    </span>
                    <span className="visit-card-main">
                      <strong>{v.job.title}</strong>
                      <span>{v.customer.name}</span>
                      {v.kind === "assessment" && <span className="meta">On-site assessment</span>}
                      {v.property.address && <span className="meta">{v.property.address}</span>}
                      {v.team.length > 1 && <span className="meta">With {othersOn(v, pack.userName).join(", ")}</span>}
                      {timerIsOn(runningTimer, v) && (
                        <span className="visit-card-timer">
                          ⏱ <LiveTimer since={runningTimer!.since} />
                        </span>
                      )}
                    </span>
                    <span className={statusBadgeClass(v.status)}>{visitStatusLabel(v.status)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

// General time, until a job's timer is started. Works without signal.
function ClockInGeneral() {
  const [busy, setBusy] = useState(false);
  async function clockIn() {
    setBusy(true);
    try {
      await queueChange({ type: "clock-in", jobId: null });
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className="btn" onClick={clockIn} disabled={busy}>
      Clock In
    </button>
  );
}

function describeChange(item: OutboxItem, pack: WorkPack | null) {
  const when = dateTimeFormat.format(new Date(item.at));
  if (item.type === "assessment-status") {
    const request = pack?.visits.find((v) => v.id === item.assessmentId)?.job.title ?? "a request";
    return `${item.status === "done" ? "Complete assessment" : "Mark assessment incomplete"} on ${request} (${when})`;
  }
  const on = item.jobId ?? ("requestId" in item ? item.requestId : null);
  const title = pack?.visits.find((v) => v.job.id === on)?.job.title ?? (item.jobId ? "a job" : "an assessment");
  if (item.type === "note") {
    const text = item.body.length > 120 ? `${item.body.slice(0, 120)}…` : item.body;
    return `Note on ${title} (${when}): "${text}"`;
  }
  if (item.type === "photo") return `Photo on ${title} (${when})`;
  if (item.type === "visit-status") {
    return `${item.status === "done" ? "Complete visit" : "Mark visit incomplete"} on ${title} (${when})`;
  }
  if (!on) return `${item.type === "clock-in" ? "Clock in" : "Clock out"}, ${GENERAL} time (${when})`;
  return `${item.type === "clock-in" ? "Clock in" : "Clock out"} on ${title} (${when})`;
}

function VisitDetail({
  visit,
  online,
  status,
  timer,
  outbox,
  userName,
  canTrackTime,
  canEditTime,
}: {
  visit: WorkPackVisit;
  online: boolean;
  status: React.ReactNode;
  timer: OpenTimer | null;
  outbox: OutboxItem[];
  userName: string;
  canTrackTime: boolean;
  canEditTime: boolean;
}) {
  const { job, customer, property } = visit;
  const isAssessment = visit.kind === "assessment"; // `job` is then the request
  const [noteBody, setNoteBody] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingNotes = outbox.filter(
    (item): item is Extract<OutboxItem, { type: "note" }> =>
      item.type === "note" && item.jobId === job.id && !item.error,
  );
  const onThisJob = timerIsOn(timer, visit);
  // Just stopped the timer here and went back to General time.
  const [wentBack, setWentBack] = useState(false);
  const pendingStatus = outbox
    .filter(
      (item): item is Extract<OutboxItem, { type: "visit-status" | "assessment-status" }> =>
        ((item.type === "visit-status" && item.appointmentId === visit.id) ||
          (item.type === "assessment-status" && item.assessmentId === visit.id)) &&
        !item.error,
    )
    .at(-1);
  const visitStatus = pendingStatus?.status ?? visit.status;
  const pendingPhotos = outbox.filter(
    (item): item is PhotoChange & { error?: string } => item.type === "photo" && item.jobId === job.id && !item.error,
  );
  const [photoError, setPhotoError] = useState("");

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }
  const clockIn = () => run(() => queueChange({ type: "clock-in", ...(isAssessment ? { jobId: null, requestId: job.id } : { jobId: job.id }) }));
  const stop = (open: OpenTimer) =>
    run(async () => {
      await queueChange(stopChange(open, open.resumeGeneral ? "general" : "off"));
      setWentBack(open.resumeGeneral);
    });
  async function addNote(event: React.FormEvent) {
    event.preventDefault();
    const body = noteBody.trim();
    if (!body) return;
    await run(() => queueChange({ type: "note", jobId: job.id, body }));
    setNoteBody("");
  }
  const setVisitStatus = (next: "done" | "scheduled") =>
    run(() =>
      queueChange(
        isAssessment
          ? { type: "assessment-status", assessmentId: visit.id, status: next }
          : { type: "visit-status", jobId: job.id, appointmentId: visit.id, status: next },
      ),
    );
  async function addPhotos(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    setPhotoError("");
    await run(async () => {
      for (const file of files) {
        try {
          await queuePhoto(job.id, file);
        } catch {
          setPhotoError("A photo couldn't be saved on this device. Try again.");
        }
      }
    });
    input.value = "";
  }
  // Needs signal, and a clock-in that has reached the server.
  const editStart =
    canEditTime &&
    timer &&
    (online && timer.timeEntryId ? (
      <Link className="btn-text" href={editStartHref(timer.timeEntryId, `/visits?open=${visit.id}`)}>
        Edit start time
      </Link>
    ) : (
      <span className="meta"> You can edit the start time once this has synced.</span>
    ));
  const phone = customer.phone ?? visit.contacts.find((c) => c.phone)?.phone ?? null;

  return (
    <>
      <a href="#" className="visits-back">
        ← My Visits
      </a>
      <div className="page-header">
        <h1>{job.title}</h1>
        <span className={statusBadgeClass(visitStatus)}>{visitStatusLabel(visitStatus)}</span>
      </div>
      {status}

      <div className="card visit-summary">
        <p className="visit-client">{customer.name}</p>
        <p>
          {dayFormat.format(visitDay(visit))}
          <br />
          {timeRange(visit)}
        </p>
        {visit.team.length > 1 && (
          <p>
            <strong>With:</strong> {othersOn(visit, userName).join(", ")}
          </p>
        )}
        <div className="visit-actions">
          {visitStatus === "done" ? (
            <button type="button" className="btn btn-secondary" onClick={() => setVisitStatus("scheduled")} disabled={busy}>
              Mark Incomplete
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setVisitStatus("done")} disabled={busy}>
              {isAssessment ? "Complete Assessment" : "Complete Visit"}
            </button>
          )}
          {phone && (
            <a className="btn btn-secondary" href={`tel:${phone}`}>
              Call
            </a>
          )}
          {property.address && (
            <a className="btn btn-secondary" href={mapsUrl(property.address)} target="_blank" rel="noreferrer">
              Directions
            </a>
          )}
          {customer.email && (
            <a className="btn btn-secondary" href={`mailto:${customer.email}`}>
              Email
            </a>
          )}
          {online ? (
            <Link className="btn btn-secondary" href={isAssessment ? `/service-requests/${job.id}` : `/jobs/${job.id}`}>
              {isAssessment ? "Open request" : "Open job"}
            </Link>
          ) : (
            <span className="btn btn-secondary" aria-disabled="true" title="Needs signal">
              {isAssessment ? "Open request" : "Open job"} (needs signal)
            </span>
          )}
        </div>
        {visit.team.length > 1 && visitStatus !== "done" && (
          <p className="meta">Completing this {isAssessment ? "assessment" : "visit"} completes it for everyone on it.</p>
        )}
      </div>

      {(canTrackTime || onThisJob) && <div className="card visit-timer">
        <p className="section-title">Time tracking</p>
        {timer && onThisJob ? (
          <>
            <p className="visit-timer-clock">
              <LiveTimer since={timer.since} />
            </p>
            <p className="meta">Clocked in at {timeFormat.format(new Date(timer.since))}</p>
            <button type="button" className="btn" onClick={() => stop(timer)} disabled={busy}>
              {timer.resumeGeneral ? "Stop Timer" : "Clock Out"} · <LiveTimer since={timer.since} />
            </button>
            {editStart}
            {timer.resumeGeneral && (
              <p className="meta">You&apos;ll go back to General time. Done working? Use Clock Out at the top instead.</p>
            )}
          </>
        ) : (
          <>
            {timer && wentBack && isGeneralTimer(timer) ? (
              <p className="notice notice-warning" role="status">
                <strong>You&apos;re still on the clock.</strong> This {isAssessment ? "assessment" : "job"}&apos;s timer stopped and General time is running
                again. Clock out when you&apos;re done working.
              </p>
            ) : timer ? (
              <p className="meta">
                You&apos;re timing <strong>{timer.jobTitle}</strong>. Clocking in here stops that timer.
              </p>
            ) : null}
            {/* As in Jobber, a completed assessment is reopened before it's timed again. */}
            {isAssessment && visitStatus === "done" ? (
              <p className="meta">Mark the assessment incomplete to clock in on it again.</p>
            ) : (
              <button type="button" className="btn" onClick={clockIn} disabled={busy}>
                Clock In
              </button>
            )}
          </>
        )}
        {!online && <p className="meta">Saved on this device; it syncs when you&apos;re back online.</p>}
      </div>}

      <div className="card">
        <p className="section-title">Instructions</p>
        {visit.instructions && <p className="visit-text">{visit.instructions}</p>}
        {visit.instructions && job.description && (
          <p className="visit-text">
            <strong>{isAssessment ? "Request details:" : "For the whole job:"}</strong> {job.description}
          </p>
        )}
        {!visit.instructions && <p className="visit-text">{job.description || "No instructions."}</p>}
        <p className="meta">
          {isAssessment ? "On-site assessment" : jobTypeLabel(job.type)}
        </p>
      </div>

      <div className="card">
        <p className="section-title">Property</p>
        {property.label && <p>{property.label}</p>}
        <p>{property.address ?? "No address."}</p>
        {property.accessNotes && (
          <p className="visit-text">
            <strong>Access notes:</strong> {property.accessNotes}
          </p>
        )}
      </div>

      {(visit.contacts.length > 0 || customer.phone || customer.email) && (
        <div className="card">
          <p className="section-title">Contacts</p>
          <ul className="visit-contacts">
            {(customer.phone || customer.email) && (
              <li>
                <strong>{customer.name}</strong>
                {customer.phone && <a href={`tel:${customer.phone}`}>{customer.phone}</a>}
                {customer.email && <a href={`mailto:${customer.email}`}>{customer.email}</a>}
              </li>
            )}
            {visit.contacts.map((c, i) => (
              <li key={i}>
                <strong>{c.name}</strong>
                {c.role && <span className="meta">{c.role}</span>}
                {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
                {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!isAssessment && (
        <>
          <div className="card">
            <p className="section-title">Line items</p>
            {visit.lineItems.length === 0 ? (
              <p className="meta">No line items.</p>
            ) : (
              <ul className="visit-lines">
                {visit.lineItems.map((li, i) => (
                  <li key={i}>
                    <span>{li.description}</span>
                    <span className="meta">× {Number(li.quantity)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <p className="section-title">Photos</p>
            <div className="visit-photo-form">
              <label className={`btn${busy ? " is-disabled" : ""}`}>
                Add Photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={addPhotos}
                  disabled={busy}
                />
              </label>
            </div>
            {photoError && <p className="error-text">{photoError}</p>}
            {visit.photos.length === 0 && pendingPhotos.length === 0 ? (
              <p className="meta">No photos yet.</p>
            ) : (
              <ul className="visit-photos">
                {pendingPhotos.map((p) => (
                  <li key={p.id}>
                    <PendingPhoto id={p.id} />
                    <span className="meta">
                      {p.category ? formatEnum(p.category) : "Photo"} <span className="badge badge-warning">Waiting to sync</span>
                    </span>
                  </li>
                ))}
                {visit.photos.map((p) => (
                  <li key={p.url}>
                    {online ? (
                      <a href={p.url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt={p.category ? formatEnum(p.category) : "Job photo"} loading="lazy" />
                      </a>
                    ) : (
                      <span className="visit-photo-offline">Needs signal</span>
                    )}
                    <span className="meta">
                      {p.category ? formatEnum(p.category) : "Photo"} · {p.author}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <p className="section-title">Notes</p>
            <form className="stack visit-note-form" onSubmit={addNote}>
              <label htmlFor="noteBody" className="sr-only">
                New note
              </label>
              <textarea
                id="noteBody"
                rows={3}
                placeholder="Add a note…"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
              />
              <div>
                <button type="submit" className="btn" disabled={busy || !noteBody.trim()}>
                  Save Note
                </button>
              </div>
            </form>
            {visit.notes.length === 0 && pendingNotes.length === 0 ? (
              <p className="meta">No notes yet.</p>
            ) : (
              <ul className="visit-notes">
                {pendingNotes
                  .slice()
                  .reverse()
                  .map((n) => (
                    <li key={n.id}>
                      <p className="meta">
                        {userName} · {dateTimeFormat.format(new Date(n.at))}{" "}
                        <span className="badge badge-warning">Waiting to sync</span>
                      </p>
                      <p className="visit-text">{n.body}</p>
                    </li>
                  ))}
                {visit.notes.map((n, i) => (
                  <li key={i}>
                    <p className="meta">
                      {n.author} · {dateTimeFormat.format(new Date(n.createdAt))}
                    </p>
                    <p className="visit-text">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </>
  );
}

// A photo still on this device, shown from its saved copy.
function PendingPhoto({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    void loadPhoto(id).then((blob) => {
      if (!blob || cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="Photo waiting to sync" /> : <span className="visit-photo-offline">Photo</span>;
}
