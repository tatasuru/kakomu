// Web Push を受け取るだけの Service Worker(試作。docs/specs/web-push.md)。
// fetch は扱わない。通信を横取りすると、先読みとキャッシュの設計(src/client/navCache.ts)とずれるため。

self.addEventListener("push", (event) => {
  if (!event.data) {
    return;
  }
  let data;
  try {
    data = event.data.json();
  } catch {
    data = { title: "KAKOMU", body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "KAKOMU", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // 同じオリジンの URL だけ開く。
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) {
            await client.navigate(url).catch(() => {});
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
