import { memberTable } from "@auth-schema";
import { and, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { LOG_DAYS_PER_PAGE, RECENTLY_BOUGHT_LIMIT } from "../shared/log";
import { deleteItem, updateItem } from "./items";
import { purchaseLog, recentlyBought } from "./log";
import { insertMember } from "./testing/groupRows";
import { HOUR, NOW, add, itemOf, resetItemRows, update } from "./testing/itemRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const DAY = 24 * HOUR;
const utc = (iso: string) => Date.parse(`${iso}Z`);

/** 品目を足して、`at` に `userId` が買ったことにする。 */
async function buy(name: string, at: number, userId = "tatsu") {
  const item = itemOf(await add(name, {}, "home", at));
  itemOf(
    await updateItem({
      groupId: "home",
      userId,
      itemId: item.id,
      change: { status: "purchased" },
      now: at,
    }),
  );
  return item;
}

const namesByDay = (log: Awaited<ReturnType<typeof purchaseLog>>) =>
  log.days.map((day) => [day.dayStart, day.items.map((item) => item.name)]);

beforeEach(async () => {
  await resetItemRows();
  await db.update(memberTable).set({ displayName: "たつ" }).where(eq(memberTable.userId, "tatsu"));
});

describe("日付の境目", () => {
  it("JST の 0:00 の前と後に買ったものは、別の日に出る", async () => {
    await buy("牛乳", utc("2026-12-02T14:59:59.999"));
    await buy("卵", utc("2026-12-02T15:00:00.000"));
    await buy("豆腐", utc("2026-12-01T15:00:00.000"));

    expect(namesByDay(await purchaseLog("home", null))).toEqual([
      [utc("2026-12-02T15:00:00.000"), ["卵"]],
      [utc("2026-12-01T15:00:00.000"), ["牛乳", "豆腐"]],
    ]);
  });

  it("JST の朝(UTC では前の日)に買ったものも、読む日の数を UTC の日で数えずに同じ日に出す", async () => {
    // 1日おきの8日に、JST の 8:00 と 10:00 で1つずつ。UTC の日で数えると16日になり、15日で切ると最後の日が欠ける。
    for (let i = 0; i < 8; i += 1) {
      const day = utc("2026-12-02T15:00:00.000") - i * 2 * DAY;
      await buy(`朝${i}`, day + 8 * HOUR);
      await buy(`昼${i}`, day + 10 * HOUR);
    }

    const log = await purchaseLog("home", null);
    expect(log.days.map((day) => day.items.length)).toEqual(Array.from({ length: 8 }, () => 2));
    expect(log.nextBefore).toBeNull();
  });

  it("1日の中は、新しく買った順に並ぶ", async () => {
    await buy("牛乳", NOW);
    await buy("卵", NOW + HOUR);

    const [day] = (await purchaseLog("home", null)).days;
    expect(day?.items.map((item) => item.name)).toEqual(["卵", "牛乳"]);
  });
});

describe("もっと見る", () => {
  it("買ったものがある日を14日ずつ返し、15日目は次に回す", async () => {
    // 1日おきに15日。買ったものの無い日は数えない。
    for (let i = 0; i <= LOG_DAYS_PER_PAGE; i += 1) {
      await buy(`品目${i}`, NOW - i * 2 * DAY);
    }

    const first = await purchaseLog("home", null);
    expect(first.days).toHaveLength(LOG_DAYS_PER_PAGE);
    expect(first.nextBefore).toBe(first.days.at(-1)?.dayStart);

    const second = await purchaseLog("home", first.nextBefore);
    expect(namesByDay(second)).toEqual([[expect.any(Number), [`品目${LOG_DAYS_PER_PAGE}`]]]);
    expect(second.nextBefore).toBeNull();
  });

  it("次の日の境目(JST の 0:00)ちょうどに買ったものは、前の回にだけ出る", async () => {
    for (let i = 1; i < LOG_DAYS_PER_PAGE; i += 1) {
      await buy(`品目${i}`, NOW - i * DAY);
    }
    const boundary = utc("2026-11-18T15:00:00.000");
    await buy("境目", boundary);
    await buy("前の日", boundary - 1);

    const first = await purchaseLog("home", null);
    expect(first.nextBefore).toBe(boundary);
    expect(first.days.at(-1)?.items.map((item) => item.name)).toEqual(["境目"]);

    const second = await purchaseLog("home", boundary);
    expect(namesByDay(second)).toEqual([[utc("2026-11-17T15:00:00.000"), ["前の日"]]]);
  });

  it("14日以内なら次は無い", async () => {
    await buy("牛乳", NOW);

    expect((await purchaseLog("home", null)).nextBefore).toBeNull();
  });
});

describe("出すもの", () => {
  it("買うもの・消したもの・ほかのグループの品目は出さない", async () => {
    await add("買うもの", {}, "home");
    const deleted = await buy("消したもの", NOW);
    await deleteItem("home", deleted.id, NOW + HOUR);
    const theirs = itemOf(await add("ほかのグループ", {}, "others"));
    await update(theirs.id, { status: "purchased" }, NOW, "others");
    await buy("牛乳", NOW);

    expect(namesByDay(await purchaseLog("home", null))).toEqual([[expect.any(Number), ["牛乳"]]]);
  });

  it("買った人の表示名を出し、抜けた人は null にする", async () => {
    await insertMember("home", "other", "member");
    await db
      .update(memberTable)
      .set({ displayName: "パートナー" })
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, "other")));
    await buy("牛乳", NOW, "tatsu");
    await buy("卵", NOW + 1, "other");

    expect((await purchaseLog("home", null)).days[0]?.items).toMatchObject([
      { name: "卵", purchasedBy: "パートナー", quantity: 1, unit: "パック" },
      { name: "牛乳", purchasedBy: "たつ" },
    ]);

    // other は others のメンバーのままでも、home から抜ければ「抜けたメンバー」になる。
    await db
      .delete(memberTable)
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, "other")));
    expect((await purchaseLog("home", null)).days[0]?.items).toMatchObject([
      { name: "卵", purchasedBy: null },
      { name: "牛乳", purchasedBy: "たつ" },
    ]);
  });
});

describe("最近買ったもの", () => {
  it("買ったものだけを新しい順に10件返し、買った人の表示名を付ける", async () => {
    await add("買うもの", {}, "home");
    const deleted = await buy("消したもの", NOW + 100 * HOUR);
    await deleteItem("home", deleted.id, NOW + 101 * HOUR);
    const theirs = itemOf(await add("ほかのグループ", {}, "others"));
    await update(theirs.id, { status: "purchased" }, NOW + 100 * HOUR, "others");
    for (let i = 0; i <= RECENTLY_BOUGHT_LIMIT; i += 1) {
      await buy(`品目${i}`, NOW - i * DAY);
    }

    const recent = await recentlyBought("home");
    expect(recent.map((item) => item.name)).toEqual(
      Array.from({ length: RECENTLY_BOUGHT_LIMIT }, (_, i) => `品目${i}`),
    );
    expect(recent[0]).toMatchObject({ purchasedAt: NOW, purchasedBy: "たつ" });
  });
});
