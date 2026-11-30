"use client";

import { useEffect } from "react";

/** Registers the service worker used for Home-Screen install (PWA) and Web Push notifications. */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production" && !window.location.search.includes("sw=1")) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Non-fatal: the app works without a service worker.
    });
  }, []);
  return null;
}
