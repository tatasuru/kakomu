import { pushSubscriptionTable } from "@schema";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { thankRequest } from "./requestReplies";
import { listRequests } from "./requestList";
import { NOW } from "./testing/itemRows";
import { buy, idOf, item, resetRequestRows, send } from "./testing/requestRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);
vi.mock("./push", () => ({ sendToUser: vi.fn(async () => ({ sent: 1, removed: 0, failed: 0 })) }));

beforeEach(resetRequestRows);

describe("listRequests", () => {
  it("頼まれた人には引き受けられる依頼を、頼める相手には通知の有無を返す", async () => {
    await db.insert(pushSubscriptionTable).values({
      id: "sub",
      userId: "yu",
      endpoint: "https://fcm.googleapis.com/fcm/send/yu",
      p256dh: "p",
      auth: "a",
      createdAt: NOW,
    });
    const id = idOf(await send([await item("牛乳")], null, "帰りに"));

    const forYu = await listRequests("home", "yu", null);
    expect(forYu.requests).toEqual([
      expect.objectContaining({ id, fromName: "たつ", mine: false, canAccept: true, done: false }),
    ]);
    expect(forYu.members).toEqual([
      { userId: "tatsu", name: "たつ", notify: false },
      { userId: "mi", name: "メンバー", notify: false },
    ]);
    expect((await listRequests("home", "tatsu", null)).members).toContainEqual({
      userId: "yu",
      name: "ゆう",
      notify: true,
    });
    expect((await listRequests("others", "other", null)).requests).toEqual([]);
  });

  it("全部買われた依頼は、通知から開いたときだけ返し、頼んだ人がありがとうを送れる", async () => {
    const ids = [await item("牛乳")];
    const id = idOf(await send(ids));
    await buy("yu", ids[0]);

    expect((await listRequests("home", "tatsu", null)).requests).toEqual([]);
    const [request] = (await listRequests("home", "tatsu", id)).requests;
    expect(request).toMatchObject({ mine: true, done: true, doneName: "ゆう", canThank: true });
    await thankRequest("home", "tatsu", id, NOW);
    const [thanked] = (await listRequests("home", "tatsu", id)).requests;
    expect(thanked.canThank).toBe(false);
  });
});
