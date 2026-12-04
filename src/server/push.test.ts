import { userTable } from "@auth-schema";
import { pushSubscriptionTable } from "@schema";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { deleteSubscription, saveSubscription, sendToUser } from "./push";
import { insertUser } from "./testing/groupRows";

const { env, sendNotification } = vi.hoisted(() => ({
  env: {
    VAPID_PUBLIC_KEY: "public",
    VAPID_PRIVATE_KEY: "private",
    VAPID_SUBJECT: "mailto:dev@kakomu.test",
  },
  sendNotification: vi.fn(
    async (_target: { endpoint: string }, _payload?: string, _options?: unknown) => ({}),
  ),
}));

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);
vi.mock("void/env", () => ({ env }));
vi.mock("web-push", () => ({ default: { sendNotification } }));

const NOW = Date.parse("2026-12-04T03:00:00Z");
const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: "p256dh", auth: "auth" } });
const rows = () => db.select().from(pushSubscriptionTable);
const PAYLOAD = { title: "KAKOMU", body: "牛乳お願い", url: "/" };

beforeEach(async () => {
  await db.delete(pushSubscriptionTable);
  await db.delete(userTable);
  await insertUser("alice");
  await insertUser("bob");
  env.VAPID_PUBLIC_KEY = "public";
  sendNotification.mockReset().mockResolvedValue({});
});

describe("saveSubscription", () => {
  it("同じ端末でほかの人がオンにしたら、その人に付け替える", async () => {
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/1"), NOW);
    await saveSubscription("bob", sub("https://fcm.googleapis.com/fcm/send/1"), NOW + 1);
    expect((await rows()).map((row) => row.userId)).toEqual(["bob"]);
  });
});

describe("deleteSubscription", () => {
  it("ほかの人の端末の行は消さない", async () => {
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/1"), NOW);
    await deleteSubscription("bob", "https://fcm.googleapis.com/fcm/send/1");
    expect(await rows()).toHaveLength(1);
  });
});

describe("sendToUser", () => {
  it("その人の端末にだけ送る", async () => {
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/a1"), NOW);
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/a2"), NOW);
    await saveSubscription("bob", sub("https://fcm.googleapis.com/fcm/send/b1"), NOW);
    expect(await sendToUser("alice", PAYLOAD)).toEqual({ sent: 2, removed: 0, failed: 0 });
    const endpoints = sendNotification.mock.calls.map(([target]) => target.endpoint);
    expect([...endpoints].sort()).toEqual([
      "https://fcm.googleapis.com/fcm/send/a1",
      "https://fcm.googleapis.com/fcm/send/a2",
    ]);
  });

  it("404・410 の宛先は消し、ほかの失敗では残す", async () => {
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/gone"), NOW);
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/missing"), NOW);
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/busy"), NOW);
    const statuses = new Map([
      ["https://fcm.googleapis.com/fcm/send/gone", 410],
      ["https://fcm.googleapis.com/fcm/send/missing", 404],
      ["https://fcm.googleapis.com/fcm/send/busy", 503],
    ]);
    sendNotification.mockImplementation(async (target) => {
      const status = statuses.get(target.endpoint);
      throw Object.assign(new Error("push"), { name: "WebPushError", statusCode: status });
    });
    expect(await sendToUser("alice", PAYLOAD)).toEqual({ sent: 0, removed: 2, failed: 1 });
    expect((await rows()).map((row) => row.endpoint)).toEqual([
      "https://fcm.googleapis.com/fcm/send/busy",
    ]);
  });

  it("配達サーバーでない宛先には送らず、行を消す", async () => {
    await db.insert(pushSubscriptionTable).values({
      id: "old",
      userId: "alice",
      endpoint: "https://evil.example/push",
      p256dh: "p256dh",
      auth: "auth",
      createdAt: NOW,
    });
    expect(await sendToUser("alice", PAYLOAD)).toEqual({ sent: 0, removed: 1, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
    expect(await rows()).toHaveLength(0);
  });

  it("鍵が置かれていなければ送らない", async () => {
    env.VAPID_PUBLIC_KEY = "";
    await saveSubscription("alice", sub("https://fcm.googleapis.com/fcm/send/a1"), NOW);
    expect(await sendToUser("alice", PAYLOAD)).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
