import { itemTable } from "@schema";
import { db, inArray } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { cancelRequest } from "./requestCancel";
import { acceptRequest } from "./requestReplies";
import { NOW } from "./testing/itemRows";
import { buy, idOf, item, requestRow, resetRequestRows, send } from "./testing/requestRows";

const { sendToUser } = vi.hoisted(() => ({
  sendToUser: vi.fn(async (_userId: string, _payload: { body: string }) => ({ sent: 1 })),
}));
vi.mock("./push", () => ({ sendToUser }));
vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

let ids: Array<string> = [];
const cancel = (requestId: string, change: { userId?: string; removeItems?: boolean } = {}) =>
  cancelRequest({
    groupId: "home",
    userId: "tatsu",
    requestId,
    removeItems: false,
    now: NOW + 10,
    ...change,
  });
const rows = async () => {
  const found = await db.select().from(itemTable).where(inArray(itemTable.id, ids));
  return ids.map((id) => found.find((row) => row.id === id));
};
const notified = () => sendToUser.mock.calls.map(([userId, { body }]) => [userId, body]);

beforeEach(async () => {
  await resetRequestRows();
  ids = [await item("牛乳"), await item("卵"), await item("豆腐")];
});

describe("依頼の取り消し", () => {
  it("品目をリストに残して取り消し、頼んだ相手の全員に知らせる", async () => {
    const id = idOf(await send(ids));
    sendToUser.mockClear();
    expect(await cancel(id)).toMatchObject({ ok: true });
    expect(await requestRow(id)).toBeUndefined();
    for (const row of await rows()) {
      expect(row).toMatchObject({ requestId: null, deletedAt: null, status: "to_buy" });
    }
    expect(notified()).toHaveLength(2);
    expect(notified()).toEqual(
      expect.arrayContaining([
        ["mi", "牛乳・卵ほか1品の依頼を取り消しました"],
        ["yu", "牛乳・卵ほか1品の依頼を取り消しました"],
      ]),
    );
  });

  it("品目も消すときは、買った品目を残す。引き受けた人がいれば、その人にだけ知らせる", async () => {
    const id = idOf(await send(ids));
    await acceptRequest("home", "yu", id, NOW);
    await buy("yu", ids[0]);
    sendToUser.mockClear();
    await cancel(id, { removeItems: true });
    const [milk, egg, tofu] = await rows();
    expect(milk).toMatchObject({ status: "purchased", purchasedBy: "yu", deletedAt: null });
    expect([egg?.deletedAt, tofu?.deletedAt]).toEqual([NOW + 10, NOW + 10]);
    expect(notified()).toEqual([["yu", "卵・豆腐の依頼を取り消しました"]]);
  });

  it("頼んだ本人でない人・ほかのグループ・全部買われた後は断り、何も変えない", async () => {
    const id = idOf(await send(ids));
    expect(await cancel(id, { userId: "yu", removeItems: true })).toMatchObject({
      reason: "not_allowed",
    });
    expect(
      await cancelRequest({
        groupId: "others",
        userId: "tatsu",
        requestId: id,
        removeItems: true,
        now: NOW,
      }),
    ).toMatchObject({ reason: "not_found" });
    expect((await rows()).map((row) => [row?.requestId, row?.deletedAt])).toEqual(
      ids.map(() => [id, null]),
    );

    for (const itemId of ids) {
      await buy("yu", itemId);
    }
    expect(await cancel(id, { removeItems: true })).toMatchObject({ reason: "already_done" });
    expect(await requestRow(id)).toBeDefined();
  });
});
