// The copy of "My Visits" kept on this device (browser-side only).
//
// The work pack lives in IndexedDB; the service worker keeps the My Visits
// page itself (code, not data) so it opens with no signal. Both are deleted
// on log-out, when someone else signs in on the device, and when offline
// working is turned off in Settings.

import type { WorkPack } from "./work-pack";

const DB_NAME = "stone-systems-offline";
const STORE = "kv";
const PACK_KEY = "workPack";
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

/** Deletes everything offline working keeps on this device. */
export async function clearOfflineData() {
  memoryPack = null;
  await Promise.allSettled([
    new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(DB_NAME);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    }),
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
