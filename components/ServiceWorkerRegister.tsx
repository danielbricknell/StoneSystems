"use client";

import { useEffect } from "react";

// Registers /sw.js so browsers offer to install the app.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.error("Service worker registration failed:", err);
      });
    }
  }, []);
  return null;
}
