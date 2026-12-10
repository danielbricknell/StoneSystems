"use client";

import { useEffect } from "react";
import {
  clearOfflineData,
  forgetOtherUsers,
  loadWorkPack,
  refreshWorkPack,
  setCurrentUser,
  syncOutbox,
} from "@/lib/offline-store";

const DEFAULT_REFRESH_MINUTES = 5;

// Signed in: sends changes made offline and keeps this device's copy of My
// Visits up to date (on opening the app, every few minutes while it's open,
// and when the signal comes back).
export function OfflineSync({ userId }: { userId: string }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    async function tick() {
      await syncOutbox();
      await refreshWorkPack();
      const minutes = (await loadWorkPack())?.refreshMinutes ?? DEFAULT_REFRESH_MINUTES;
      if (!stopped) timer = setTimeout(tick, minutes * 60_000);
    }
    function onOnline() {
      clearTimeout(timer);
      tick();
    }

    setCurrentUser(userId);
    forgetOtherUsers(userId).finally(tick);
    window.addEventListener("online", onOnline);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [userId]);
  return null;
}

// Signed out (log-in page): nothing of the last person's stays on the device.
export function ClearOfflineData() {
  useEffect(() => {
    clearOfflineData();
  }, []);
  return null;
}
