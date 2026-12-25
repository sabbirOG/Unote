// Shows notifications while the site is closed. It keeps no pages and touches no requests.
self.addEventListener("push", (event) => {
  let news = {};
  try { news = event.data.json(); } catch { /* shown without its text */ }
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // An open tab already shows it. Safari ends subscriptions that show nothing, so there it always appears.
    const safari = /^((?!chrome|chromium|android|firefox).)*safari/i.test(self.navigator.userAgent);
    if (!safari && tabs.some((tab) => tab.visibilityState === "visible")) return;
    await self.registration.showNotification("NotesforNotes", {
      body: news.message || "You have a new notification.", tag: news.tag, icon: "/icon-192.png", data: { link: news.link || "/dashboard/notifications" },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.link, self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const same = tabs.find((tab) => tab.url === url);
    return same ? same.focus() : self.clients.openWindow(url);
  })());
});
