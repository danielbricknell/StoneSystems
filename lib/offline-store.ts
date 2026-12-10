// The copy of "My Visits" kept on this device (browser-side only).
//
// The work pack lives in IndexedDB; the service worker keeps the My Visits
// page itself (code, not data) so it opens with no signal. Both are deleted
// on log-out, when someone else signs in on the device, and when offline
// working is turned off in Settings.
//
// Changes made on the device (notes, clock in/out) go into an "outbox" first
// and are sent to /api/field/sync as soon as there's signal. Each is tagged
// with the person who made it and only ever sent under their sign-in, so
// unsent changes survive log-out and someone else signing in.

import type { ChangeResult, FieldChange } from "./field-sync";
import type { WorkPack } from "./work-pack";

const DB_NAME = "stone-systems-offline";
const STORE = "kv";
const PACK_KEY = "workPack";
const OUTBOX_KEY = "outbox";
export const OUTBOX_EVENT = "stone-systems:outbox";
export const VISITS_CACHE = "stone-systems-visits";
export const WORK_PACK_EVENT = "stone-systems:work-pack";

export type RefreshResult =
  | { status: "ok"; pack: WorkPack }
  | { status: "offline" | "failed" | "signed-out" };

// Online but not allowed to keep a copy: held in memory only.
let memoryPack: WorkPack | null = null;
let inFlight: Promise<RefreshResult> | null = null;
let lastRefresh = 0;
const MIN_REFRESH_GAP_MS = 15_000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadWorkPack(): Promise<WorkPack | null> {
  if (memoryPack) return memoryPack;
  try {
    return ((await withStore("readonly", (s) => s.get(PACK_KEY))) as WorkPack | undefined) ?? null;
  } catch {
    return null;
  }
}

function announce(pack: WorkPack | null) {
  window.dispatchEvent(new CustomEvent(WORK_PACK_EVENT, { detail: pack }));
}

/**
 * Deletes the saved visits and page from this device. Unsent changes (the
 * outbox) are kept so no one's work is lost; they're only sent under the
 * sign-in of whoever made them.
 */
export async function clearOfflineData() {
  memoryPack = null;
  await Promise.allSettled([
    withStore("readwrite", (s) => s.delete(PACK_KEY)),
    "caches" in window ? caches.delete(VISITS_CACHE) : Promise.resolve(false),
  ]);
  announce(null);
}

/** Deletes the stored copy if it belongs to someone other than `userId`. */
export async function forgetOtherUsers(userId: string) {
  const stored = await loadWorkPack();
  if (stored && stored.userId !== userId) await clearOfflineData();
}

function cachePageForOffline() {
  navigator.serviceWorker?.controller?.postMessage({ type: "cache-visits" });
}

/** Downloads a fresh copy of the signed-in person's visits. */
export async function refreshWorkPack({ force = false } = {}): Promise<RefreshResult> {
  if (inFlight) return inFlight;
  if (!navigator.onLine) return { status: "offline" };
  if (!force && Date.now() - lastRefresh < MIN_REFRESH_GAP_MS) {
    // Refreshed moments ago (e.g. by the background sync): reuse that copy.
    const pack = await loadWorkPack();
    if (pack) return { status: "ok", pack };
  }
  inFlight = (async (): Promise<RefreshResult> => {
    try {
      const res = await fetch("/api/field/work-pack", { cache: "no-store", credentials: "same-origin" });
      const isJson = res.headers.get("content-type")?.includes("application/json");
      if (res.status === 401 || res.redirected || !isJson) {
        await clearOfflineData();
        return { status: "signed-out" };
      }
      if (!res.ok) return { status: "failed" };
      const pack = (await res.json()) as WorkPack;
      lastRefresh = Date.now();
      setCurrentUser(pack.userId);
      const stored = await loadWorkPack();
      if (stored && stored.userId !== pack.userId) await clearOfflineData();
      if (pack.keepOffline) {
        memoryPack = null;
        await withStore("readwrite", (s) => s.put(pack, PACK_KEY));
        cachePageForOffline();
      } else {
        await clearOfflineData();
        memoryPack = pack;
      }
      announce(pack);
      return { status: "ok", pack };
    } catch {
      return { status: navigator.onLine ? "failed" : "offline" };
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

// ---- Outbox: changes made on this device, waiting to be sent ---------------

export type OutboxItem = FieldChange & { error?: string };
type NewChange =
  | { type: "note"; jobId: string; body: string }
  | { type: "clock-in"; jobId: string }
  | { type: "clock-out"; jobId: string; timeEntryId?: string; clockInChangeId?: string };

export type SyncResult = { status: "ok" | "offline" | "failed" | "signed-out"; applied: number };

let currentUserId: string | null = null;
let syncing: Promise<SyncResult> | null = null;

/** Who is signed in on this device right now (changes are only sent as them). */
export function setCurrentUser(userId: string) {
  currentUserId = userId;
}

export async function loadOutbox(): Promise<OutboxItem[]> {
  try {
    return ((await withStore("readonly", (s) => s.get(OUTBOX_KEY))) as OutboxItem[] | undefined) ?? [];
  } catch {
    return [];
  }
}

async function saveOutbox(items: OutboxItem[]) {
  await withStore("readwrite", (s) => s.put(items, OUTBOX_KEY));
  window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail: items }));
}

/** Saves a change on the device (with the device's time) and tries to send it. */
export async function queueChange(change: NewChange): Promise<OutboxItem> {
  if (!currentUserId) throw new Error("Not signed in");
  const item = {
    ...change,
    id: crypto.randomUUID(),
    userId: currentUserId,
    at: new Date().toISOString(),
  } as OutboxItem;
  await saveOutbox([...(await loadOutbox()), item]);
  void syncOutbox();
  return item;
}

/** Throws away a change the server refused (after the person has seen why). */
export async function discardChange(id: string) {
  await saveOutbox((await loadOutbox()).filter((item) => item.id !== id));
}

/** Sends the signed-in person's waiting changes, oldest first. */
export function syncOutbox(): Promise<SyncResult> {
  if (syncing) return syncing;
  syncing = (async (): Promise<SyncResult> => {
    try {
      const userId = currentUserId;
      const mine = (await loadOutbox()).filter((item) => item.userId === userId && !item.error);
      if (!userId || mine.length === 0) return { status: "ok", applied: 0 };
      if (!navigator.onLine) return { status: "offline", applied: 0 };

      let res: Response;
      try {
        res = await fetch("/api/field/sync", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ changes: mine.map(({ error: _error, ...change }) => change) }),
        });
      } catch {
        return { status: navigator.onLine ? "failed" : "offline", applied: 0 };
      }
      const isJson = res.headers.get("content-type")?.includes("application/json");
      if (res.status === 401 || res.redirected || !isJson) return { status: "signed-out", applied: 0 };
      if (!res.ok) return { status: "failed", applied: 0 };

      const { results } = (await res.json()) as { results: ChangeResult[] };
      const byId = new Map(results.map((r) => [r.id, r]));
      // Re-read: more changes may have been added while this was sending.
      const next: OutboxItem[] = [];
      let applied = 0;
      for (const item of await loadOutbox()) {
        const result = byId.get(item.id);
        if (result?.status === "applied" || result?.status === "duplicate") {
          applied++;
          continue;
        }
        next.push(result?.status === "rejected" ? { ...item, error: result.message ?? "Couldn't be saved." } : item);
      }
      await saveOutbox(next);
      if (applied > 0) await refreshWorkPack({ force: true });
      return { status: "ok", applied };
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}
