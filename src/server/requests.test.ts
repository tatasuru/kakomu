import { memberTable } from "@auth-schema";
import { itemRequestTable, itemTable } from "@schema";
import { and, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { deleteGroup } from "./groups";
import { deleteItem, updateItem } from "./items";
import { purgeOld } from "./purge";
import { acceptRequest, thankRequest } from "./requestReplies";
import { createRequest, REQUEST_INTERVAL_MS } from "./requests";
import type { RequestResult } from "./requests";
import { insertMember, insertUser } from "./testing/groupRows";
import { NOW, add, itemOf, resetItemRows } from "./testing/itemRows";
import { published } from "./testing/live";

const { sendToUser } = vi.hoisted(() => ({
  sendToUser: vi.fn(
    async (_userId: string, _payload: { title: string; body: string; url: string }) => ({
      sent: 1,
      removed: 0,
      failed: 0,
    }),
  ),
}));

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);
vi.mock("./push", () => ({ sendToUser }));

const DAY = 24 * 60 * 60 * 1000;

/** home の品目を足して id を返す。足した順に並ぶよう、時刻を1ずつずらす。 */
let added = 0;
const item = async (name: string) => itemOf(await add(name, {}, "home", NOW - 1000 + added++)).id;

const send = (itemIds: Array<string>, to: string | null = null, message?: string, now = NOW) =>
  createRequest({ groupId: "home", userId: "tatsu", request: { itemIds, to, message }, now });

const buy = (
  userId: string,
  itemId: string,
  now = NOW,
  status: "purchased" | "to_buy" = "purchased",
) => updateItem({ groupId: "home", userId, itemId, change: { status }, now });

/** 送った通知を、宛先・タイトル・本文の組で返す。 */
const sentTo = () =>
  sendToUser.mock.calls.map(([userId, payload]) => ({
    userId,
    title: payload.title,
    body: payload.body,
  }));

function idOf(result: RequestResult): string {
  if (!result.ok) {
    throw new Error(`依頼が断られた: ${result.reason}`);
  }
  return result.requestId;
}

const requestRow = async (id: string) =>
  (await db.select().from(itemRequestTable).where(eq(itemRequestTable.id, id)))[0];

beforeEach(async () => {
  await resetItemRows();
  for (const id of ["yu", "mi"]) {
    await insertUser(id);
    await insertMember("home", id, "member");
  }
  for (const [userId, displayName] of [
    ["tatsu", "たつ"],
    ["yu", "ゆう"],
  ]) {
    await db
      .update(memberTable)
      .set({ displayName })
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, userId)));
  }
  sendToUser.mockClear();
});

describe("createRequest", () => {
  it("品目に依頼を付け、自分以外のメンバーに通知する", async () => {
    const ids = [await item("牛乳"), await item("卵"), await item("パン")];
    published.length = 0;
    const id = idOf(await send(ids, null, "帰りに"));

    const rows = await db.select().from(itemTable).where(eq(itemTable.requestId, id));
    expect(rows).toHaveLength(3);
    expect(await requestRow(id)).toMatchObject({
      fromUserId: "tatsu",
      toUserId: null,
      itemCount: 3,
    });
    expect(sentTo()).toEqual(
      ["yu", "mi"].map((userId) => ({
        userId,
        title: "たつさんから",
        body: "牛乳・卵ほか1品お願い！\n帰りに",
      })),
    );
    expect(published.map(({ data }) => data)).toEqual([
      expect.objectContaining({ type: "items" }),
      { type: "requests" },
    ]);
  });

  it("相手を選んだら、その人にだけ通知する", async () => {
    idOf(await send([await item("牛乳")], "yu"));
    expect(sentTo().map((call) => call.userId)).toEqual(["yu"]);
  });

  it("自分・ほかのグループの人は相手にできない", async () => {
    const ids = [await item("牛乳")];
    expect(await send(ids, "tatsu")).toEqual({ ok: false, reason: "bad_recipient" });
    expect(await send(ids, "other")).toEqual({ ok: false, reason: "bad_recipient" });
  });

  it("ほかのグループの品目・購入済みの品目・消した品目が1つでもあれば、全体を断る", async () => {
    const mine = await item("牛乳");
    const theirs = itemOf(await add("卵", {}, "others")).id;
    const bought = await item("パン");
    await buy("tatsu", bought);
    const deleted = await item("米");
    await deleteItem("home", deleted, NOW);

    for (const other of [theirs, bought, deleted]) {
      expect(await send([mine, other])).toEqual({ ok: false, reason: "bad_items" });
    }
    expect(await db.select().from(itemRequestTable)).toHaveLength(0);
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it("同じ人からは1分に1回まで。断ったときは品目も変えない", async () => {
    const first = await item("牛乳");
    const second = await item("卵");
    idOf(await send([first]));
    expect(await send([second], null, undefined, NOW + REQUEST_INTERVAL_MS - 1)).toEqual({
      ok: false,
      reason: "too_soon",
    });
    const [row] = await db.select().from(itemTable).where(eq(itemTable.id, second));
    expect(row.requestId).toBeNull();
    idOf(await send([second], null, undefined, NOW + REQUEST_INTERVAL_MS + 1));
  });
});

describe("頼み直し", () => {
  it("頼まれている品目を頼み直すと新しい依頼に移り、品目の無くなった前の依頼は閉じる", async () => {
    const itemId = await item("牛乳");
    const first = idOf(await send([itemId]));
    const second = idOf(await send([itemId], null, undefined, NOW + REQUEST_INTERVAL_MS + 1));
    const [row] = await db.select().from(itemTable).where(eq(itemTable.id, itemId));
    expect(row.requestId).toBe(second);
    expect((await requestRow(first))?.doneAt).toBe(NOW + REQUEST_INTERVAL_MS + 1);
    expect((await requestRow(second))?.doneAt).toBeNull();
  });
});

describe("acceptRequest", () => {
  it("引き受けた人が押し直しても成功にし、もう一度は通知しない", async () => {
    const id = idOf(await send([await item("牛乳")]));
    await acceptRequest("home", "yu", id, NOW);
    sendToUser.mockClear();
    expect(await acceptRequest("home", "yu", id, NOW)).toEqual({ ok: true, requestId: id });
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it("引き受けたら、頼んだ人に通知する", async () => {
    const id = idOf(await send([await item("牛乳"), await item("卵")]));
    sendToUser.mockClear();
    expect(await acceptRequest("home", "yu", id, NOW)).toEqual({ ok: true, requestId: id });
    expect(sentTo()).toEqual([
      { userId: "tatsu", title: "ゆうさん", body: "牛乳・卵を引き受けました" },
    ]);
  });

  it("頼んだ本人と、宛先でない人は引き受けられない", async () => {
    const id = idOf(await send([await item("牛乳")], "yu"));
    expect(await acceptRequest("home", "tatsu", id, NOW)).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect(await acceptRequest("home", "mi", id, NOW)).toEqual({
      ok: false,
      reason: "not_allowed",
    });
  });

  it("2人が同時に引き受けても、1人だけになる", async () => {
    const id = idOf(await send([await item("牛乳")]));
    const results = await Promise.all([
      acceptRequest("home", "yu", id, NOW),
      acceptRequest("home", "mi", id, NOW),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({ reason: "already_accepted" });
  });

  it("ほかのグループの依頼は見つからない", async () => {
    const id = idOf(await send([await item("牛乳")]));
    expect(await acceptRequest("others", "other", id, NOW)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("全部買いました", () => {
  it("最後の品目が買われたら、頼んだ人に1回だけ通知する", async () => {
    const ids = [await item("牛乳"), await item("卵")];
    const id = idOf(await send(ids));
    sendToUser.mockClear();

    await buy("yu", ids[0]);
    expect(sendToUser).not.toHaveBeenCalled();
    await buy("yu", ids[1], NOW + 1);
    expect(sentTo()).toEqual([
      { userId: "tatsu", title: "ゆうさん", body: "頼んだ2品を全部買いました" },
    ]);
    expect((await requestRow(id))?.doneAt).toBe(NOW + 1);

    await buy("yu", ids[1], NOW + 2, "to_buy");
    await buy("yu", ids[1], NOW + 3);
    expect(sendToUser).toHaveBeenCalledTimes(1);
  });

  it("消した品目は残りに数えない。全部消したら、通知せずに終える", async () => {
    const ids = [await item("牛乳"), await item("卵")];
    const id = idOf(await send(ids));
    sendToUser.mockClear();
    await deleteItem("home", ids[0], NOW);
    await deleteItem("home", ids[1], NOW + 1);
    expect(sendToUser).not.toHaveBeenCalled();
    expect((await requestRow(id))?.doneAt).toBe(NOW + 1);
  });

  it("頼んだ人が自分で全部買ったら、通知しない", async () => {
    const ids = [await item("牛乳")];
    idOf(await send(ids));
    sendToUser.mockClear();
    await buy("tatsu", ids[0]);
    expect(sendToUser).not.toHaveBeenCalled();
  });
});

describe("thankRequest", () => {
  it("全部買われた後に、頼んだ人だけが1回だけ送れる。買った人に届く", async () => {
    const ids = [await item("牛乳")];
    const id = idOf(await send(ids));
    expect(await thankRequest("home", "tatsu", id, NOW)).toEqual({ ok: false, reason: "not_done" });

    await buy("yu", ids[0]);
    sendToUser.mockClear();
    expect(await thankRequest("home", "yu", id, NOW)).toEqual({ ok: false, reason: "not_allowed" });
    expect(await thankRequest("home", "tatsu", id, NOW)).toEqual({ ok: true, requestId: id });
    expect(sentTo()).toEqual([{ userId: "yu", title: "たつさん", body: "ありがとう！" }]);
    expect(await thankRequest("home", "tatsu", id, NOW)).toEqual({
      ok: false,
      reason: "already_thanked",
    });
  });
});

describe("後片付け", () => {
  it("グループを消すと、依頼も消える", async () => {
    idOf(await send([await item("牛乳")]));
    await deleteGroup("home");
    expect(await db.select().from(itemRequestTable)).toHaveLength(0);
  });

  it("30日を過ぎた依頼は消え、品目は残って依頼が外れる", async () => {
    const itemId = await item("牛乳");
    idOf(await send([itemId]));
    await purgeOld(NOW + 31 * DAY);
    expect(await db.select().from(itemRequestTable)).toHaveLength(0);
    const [row] = await db.select().from(itemTable).where(eq(itemTable.id, itemId));
    expect(row.requestId).toBeNull();
  });
});
