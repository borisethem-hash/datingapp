/* TalkRoom service worker.
 *
 * Purpose: make the site installable and display Web Push notifications.
 * Deliberately NO fetch handler / caching: every page depends on the live session and database,
 * so serving cached HTML could show stale balances, call states or another user's data.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/** Only same-origin paths may be opened from a notification. */
function safeUrl(raw) {
  try {
    const url = new URL(raw || "/", self.location.origin);
    return url.origin === self.location.origin ? url.href : self.location.origin + "/";
  } catch {
    return self.location.origin + "/";
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "TalkRoom", body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title ? data.title : "TalkRoom";
  const tag = typeof data.tag === "string" ? data.tag : undefined;
  const urgent = tag === "incoming_call" || tag === "call_request";
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    icon: "/icon.svg",
    badge: "/icon.svg",
    lang: "ja",
    tag,
    renotify: Boolean(tag),
    requireInteraction: urgent,
    vibrate: urgent ? [200, 100, 200, 100, 200] : undefined,
    data: { url: safeUrl(data.url) },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Prefer a tab that already shows the target, then any open tab of this site.
      const exact = windows.find((c) => c.url === target);
      if (exact) return exact.focus();
      const any = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (any) {
        try {
          await any.focus();
          if ("navigate" in any) return await any.navigate(target);
          return undefined;
        } catch {
          // navigate() fails for clients this worker does not control; fall through to a new window.
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});

/** Browser rotated the push subscription: re-register it with the server (best effort). */
self.addEventListener("pushsubscriptionchange", (event) => {
  const oldSub = event.oldSubscription;
  const options = oldSub && oldSub.options;
  if (!options || !options.applicationServerKey) return;
  event.waitUntil(
    (async () => {
      try {
        const sub = event.newSubscription || (await self.registration.pushManager.subscribe(options));
        const json = sub.toJSON();
        await fetch("/api/notifications/push", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: { endpoint: json.endpoint, keys: json.keys } }),
        });
        if (oldSub && oldSub.endpoint !== json.endpoint) {
          await fetch("/api/notifications/push", {
            method: "DELETE",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: oldSub.endpoint }),
          });
        }
      } catch {
        // Ignored: the member can re-enable notifications from マイページ > お知らせ.
      }
    })(),
  );
});
