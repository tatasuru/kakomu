import {
  dishCacheTable,
  emailQuotaTable,
  itemAddTable,
  joinAttemptTable,
  loginCodeSendTable,
} from "@schema";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { DISH_CACHE_MS } from "./ai/dish";
import { deleteItem } from "./items";
import { ATTEMPT_RETENTION_MS, ITEM_RETENTION_MS, purgeOld } from "./purge";
import { NOW, add, itemOf, resetItemRows, rowsOf, update } from "./testing/itemRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const LATER = NOW + ITEM_RETENTION_MS;
const names = async () => (await rowsOf("home")).map((row) => row.name).sort();

beforeEach(async () => {
  await resetItemRows();
  await db.delete(joinAttemptTable);
  await db.delete(loginCodeSendTable);
  await db.delete(emailQuotaTable);
  await db.delete(dishCacheTable);
});

describe("purgeOld", () => {
  it("消してから30日を過ぎた品目と、それを指す追加の記録を消す。30日ちょうどは残す", async () => {
    const old = itemOf(await add("牛乳"));
    await deleteItem("home", old.id, NOW - 1);
    const edge = itemOf(await add("卵"));
    await deleteItem("home", edge.id, NOW);

    await purgeOld(LATER);

    expect(await names()).toEqual(["卵"]);
    const adds = await db.select().from(itemAddTable);
    expect(adds.map((row) => row.itemId)).not.toContain(old.id);
  });

  it("買うものと購入済みの品目は、古くても消さない(履歴に使う)", async () => {
    itemOf(await add("牛乳", {}, "home", NOW - ITEM_RETENTION_MS * 2));
    const bought = itemOf(await add("卵", {}, "home", NOW - ITEM_RETENTION_MS * 2));
    await update(bought.id, { status: "purchased" }, NOW - ITEM_RETENTION_MS * 2);

    await purgeOld(LATER);

    expect(await names()).toEqual(["卵", "牛乳"]);
  });

  it("30日を過ぎた追加の記録だけを消す", async () => {
    await add("牛乳", {}, "home", NOW - 1);
    await add("卵", {}, "home", NOW + 1);

    await purgeOld(LATER);

    expect(await db.select().from(itemAddTable)).toHaveLength(1);
    expect(await names()).toEqual(["卵", "牛乳"]);
  });

  it("1日を過ぎた参加の試みとコードの送信の記録、前の日までの送信の数を消す", async () => {
    const cutoff = NOW - ATTEMPT_RETENTION_MS;
    await db.insert(joinAttemptTable).values([
      { id: "old", userId: "tatsu", at: cutoff - 1 },
      { id: "new", userId: "tatsu", at: cutoff },
    ]);
    await db.insert(loginCodeSendTable).values([
      { id: "old", emailHash: "h", ip: "ip", createdAt: cutoff - 1 },
      { id: "new", emailHash: "h", ip: "ip", createdAt: cutoff },
    ]);
    await db.insert(emailQuotaTable).values([
      { day: "2026-12-02", sentCount: 3 },
      { day: "2026-12-03", sentCount: 1 },
    ]);

    await purgeOld(NOW);

    expect((await db.select().from(joinAttemptTable)).map((row) => row.id)).toEqual(["new"]);
    expect((await db.select().from(loginCodeSendTable)).map((row) => row.id)).toEqual(["new"]);
    expect((await db.select().from(emailQuotaTable)).map((row) => row.day)).toEqual(["2026-12-03"]);
  });

  it("料理の結果は、使わなくなった(30日を過ぎた)行だけを消す", async () => {
    await db.insert(dishCacheTable).values([
      { cacheKey: "old", result: "{}", createdAt: NOW - DISH_CACHE_MS },
      { cacheKey: "new", result: "{}", createdAt: NOW - DISH_CACHE_MS + 1 },
    ]);

    await purgeOld(NOW);

    expect((await db.select().from(dishCacheTable)).map((row) => row.cacheKey)).toEqual(["new"]);
  });

  it("2回続けて呼んでも同じ結果になる", async () => {
    const old = itemOf(await add("牛乳"));
    await deleteItem("home", old.id, NOW - 1);
    await purgeOld(LATER);
    await purgeOld(LATER);
    expect(await names()).toEqual([]);
  });
});
