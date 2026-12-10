"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatEnum, statusBadgeClass } from "@/lib/format";
import { loadWorkPack, refreshWorkPack, WORK_PACK_EVENT } from "@/lib/offline-store";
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

function timeRange(visit: WorkPackVisit) {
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

function useVisitHash() {
  const [visitId, setVisitId] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setVisitId(window.location.hash.slice(1) || null);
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

  const refresh = useCallback(async (force: boolean) => {
    setRefreshing(true);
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
      refresh(false);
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
      {online && (
        <button type="button" className="btn btn-secondary btn-small" onClick={() => refresh(true)} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      )}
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
      <VisitDetail visit={visit} online={!usingSavedCopy} status={status} />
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

  const groups: { key: string; heading: string; visits: WorkPackVisit[] }[] = [];
  for (const v of pack.visits) {
    const start = new Date(v.start);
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
      </div>
      {status}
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
                      <span>{timeFormat.format(new Date(v.start))}</span>
                      <span className="meta">{timeFormat.format(new Date(v.end))}</span>
                    </span>
                    <span className="visit-card-main">
                      <strong>{v.job.title}</strong>
                      <span>{v.customer.name}</span>
                      {v.property.address && <span className="meta">{v.property.address}</span>}
                    </span>
                    <span className={statusBadgeClass(v.status)}>{formatEnum(v.status)}</span>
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

function VisitDetail({
  visit,
  online,
  status,
}: {
  visit: WorkPackVisit;
  online: boolean;
  status: React.ReactNode;
}) {
  const { job, customer, property } = visit;
  const phone = customer.phone ?? visit.contacts.find((c) => c.phone)?.phone ?? null;

  return (
    <>
      <a href="#" className="visits-back">
        ← My Visits
      </a>
      <div className="page-header">
        <h1>{job.title}</h1>
        <span className={statusBadgeClass(visit.status)}>{formatEnum(visit.status)}</span>
      </div>
      {status}

      <div className="card visit-summary">
        <p className="visit-client">{customer.name}</p>
        <p>
          {dayFormat.format(new Date(visit.start))}
          <br />
          {timeRange(visit)}
        </p>
        <div className="visit-actions">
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
            <Link className="btn btn-secondary" href={`/jobs/${job.id}`}>
              Open job
            </Link>
          ) : (
            <span className="btn btn-secondary" aria-disabled="true" title="Needs signal">
              Open job (needs signal)
            </span>
          )}
        </div>
      </div>

      <div className="card">
        <p className="section-title">Instructions</p>
        <p className="visit-text">{job.description || "No instructions."}</p>
        <p className="meta">
          {formatEnum(job.type)}
          {job.priority ? ` · ${formatEnum(job.priority)} priority` : ""} · Job {formatEnum(job.status)}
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

      {visit.team.length > 1 && (
        <div className="card">
          <p className="section-title">Team</p>
          <p>{visit.team.join(", ")}</p>
        </div>
      )}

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
        <p className="section-title">Notes</p>
        {visit.notes.length === 0 ? (
          <p className="meta">No notes yet.</p>
        ) : (
          <ul className="visit-notes">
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
  );
}
