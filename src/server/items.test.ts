import { itemTable } from "@schema";
import { db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { deleteItem, listItems, purchaseCounts, restoreItem } from "./items";
import { detachStores } from "./stores";
import {
  HOUR,
  NOW,
  add,
  itemOf,
  memoryOf,
  resetItemRows,
  rowsOf,
  update,
} from "./testing/itemRows";

let othersStore: string;
let supermarket: string;
let drugstore: string;

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

beforeEach(async () => {
  ({ supermarket, drugstore, othersStore } = await resetItemRows());
});

describe("ほかのグループ", () => {
  it("ほかのグループの品目を、変える・消す・戻すことができない", async () => {
    const theirs = itemOf(await add("牛乳", {}, "others"));
    await deleteItem("others", theirs.id, NOW);
    const before = await rowsOf("others");
    const notFound = { ok: false, reason: "not_found" };

    expect(await update(theirs.id, { status: "purchased" })).toEqual(notFound);
    expect(await update(theirs.id, { storeId: null })).toEqual(notFound);
    expect(await update(theirs.id, { quantity: 3, unit: "本" })).toEqual(notFound);
    expect(await deleteItem("home", theirs.id, NOW)).toEqual(notFound);
    expect(await restoreItem("home", theirs.id, NOW)).toEqual(notFound);

    expect(await rowsOf("others")).toEqual(before);
    expect(await memoryOf("home")).toEqual([]);
  });

  it("ほかのグループの売り場へは移せず、品目も覚えた品目も変えない", async () => {
    const mine = itemOf(await add("牛乳"));

    expect(await update(mine.id, { storeId: othersStore }, NOW + HOUR)).toEqual({
      ok: false,
      reason: "unknown_store",
    });
    expect(await rowsOf("home")).toMatchObject([{ storeId: supermarket, updatedAt: NOW }]);
    expect(await memoryOf("home")).toEqual([]);
  });

  it("一覧に、ほかのグループの品目と覚えた品目を出さない", async () => {
    const theirs = itemOf(await add("牛乳", {}, "others"));
    await update(theirs.id, { quantity: 2, unit: "本" }, NOW, "others");

    expect(await listItems("home", NOW)).toEqual({ items: [], memory: [] });
  });
});

describe("updateItem", () => {
  it("購入済みにすると買った人と時刻を入れ、買うものに戻すと空にする", async () => {
    const item = itemOf(await add("牛乳"));

    expect(itemOf(await update(item.id, { status: "purchased" }, NOW + HOUR))).toMatchObject({
      status: "purchased",
      purchasedBy: "tatsu",
      purchasedAt: NOW + HOUR,
      updatedAt: NOW + HOUR,
    });
    expect(itemOf(await update(item.id, { status: "to_buy" }, NOW + 2 * HOUR))).toMatchObject({
      status: "to_buy",
      purchasedBy: null,
      purchasedAt: null,
    });
  });

  it("売り場を移すと assignedBy を user にし、覚えた品目に人が決めた売り場として書く", async () => {
    const item = itemOf(await add("牛乳"));

    expect(itemOf(await update(item.id, { storeId: null }))).toMatchObject({
      storeId: null,
      assignedBy: "user",
    });
    expect(await memoryOf("home")).toMatchObject([
      { storeId: null, quantity: 1, unit: "本", source: "user" },
    ]);
  });

  it("数量を変えると、覚えた品目の数と単位だけを上書きし、売り場は残す", async () => {
    const item = itemOf(await add("牛乳"));
    await update(item.id, { storeId: drugstore });
    // 覚えた売り場と品目の売り場を違えておき、覚えた売り場が品目の値で上書きされないことを見る。
    await db.update(itemTable).set({ storeId: supermarket }).where(eq(itemTable.id, item.id));

    expect(itemOf(await update(item.id, { quantity: 1.5, unit: "L" }))).toMatchObject({
      quantity: 1.5,
      unit: "L",
    });
    expect(await memoryOf("home")).toMatchObject([
      { storeId: drugstore, quantity: 1.5, unit: "L", source: "user" },
    ]);
  });

  it("消した品目は変えない", async () => {
    const item = itemOf(await add("牛乳"));
    await deleteItem("home", item.id, NOW);

    expect(await update(item.id, { status: "purchased" })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("deleteItem・restoreItem", () => {
  it("消すと一覧から外れ、2回目は最初の時刻のまま。戻すと一覧に戻る", async () => {
    const item = itemOf(await add("牛乳"));

    expect(itemOf(await deleteItem("home", item.id, NOW + HOUR)).deletedAt).toBe(NOW + HOUR);
    expect(itemOf(await deleteItem("home", item.id, NOW + 2 * HOUR)).deletedAt).toBe(NOW + HOUR);
    expect((await listItems("home", NOW)).items).toEqual([]);

    expect(itemOf(await restoreItem("home", item.id, NOW + 3 * HOUR)).deletedAt).toBeNull();
    expect((await listItems("home", NOW)).items).toMatchObject([{ id: item.id }]);
  });
});

async function purchase(name: string, at: number): Promise<string> {
  const item = itemOf(await add(name));
  await update(item.id, { status: "purchased" }, at);
  return item.id;
}

describe("listItems", () => {
  it("買うもの全部と、今日(JST)買ったものだけを返す", async () => {
    // 2026-12-03 0:00 JST は 2026-12-02 15:00 UTC。
    const todayStart = Date.parse("2026-12-02T15:00:00Z");
    const toBuy = itemOf(await add("牛乳"));
    await purchase("卵", todayStart - 1);
    const today = await purchase("トマト", todayStart);

    const { items } = await listItems("home", NOW);

    expect(items.map((item) => item.id)).toEqual([toBuy.id, today]);
  });
});

describe("purchaseCounts", () => {
  const DAY = 24 * HOUR;

  it("直近60日に買った品目を nameKey ごとに数え、回数の多い順・最近の順に並べる", async () => {
    await purchase("牛乳", NOW - DAY);
    await purchase("ぎゅうにゅう", NOW - 2 * DAY);
    await purchase("卵", NOW - DAY);
    await purchase("トマト", NOW);

    expect(await purchaseCounts("home", NOW)).toEqual([
      { nameKey: "牛乳", name: "牛乳", count: 2, lastPurchasedAt: NOW - DAY },
      { nameKey: "とまと", name: "トマト", count: 1, lastPurchasedAt: NOW },
      { nameKey: "卵", name: "卵", count: 1, lastPurchasedAt: NOW - DAY },
    ]);
  });

  it("61日前より古い購入・消した品目・買うもの・ほかのグループは数えない", async () => {
    await purchase("牛乳", NOW - 61 * DAY);
    const deleted = await purchase("卵", NOW);
    await deleteItem("home", deleted, NOW);
    await add("トマト");
    const theirs = itemOf(await add("バナナ", {}, "others"));
    await update(theirs.id, { status: "purchased" }, NOW, "others");

    expect(await purchaseCounts("home", NOW)).toEqual([]);
  });
});

describe("detachStores", () => {
  it("消す売り場の品目と覚えた品目を「その他」にし、ほかの売り場とグループは変えない", async () => {
    const milk = itemOf(await add("牛乳"));
    const tissue = itemOf(await add("ティッシュ"));
    await update(milk.id, { quantity: 2, unit: "本" });
    const theirs = itemOf(await add("牛乳", {}, "others"));

    await db.batch([...detachStores("home", [supermarket], NOW + HOUR)]);

    const rows = await rowsOf("home");
    expect(rows.find((row) => row.id === milk.id)).toMatchObject({
      storeId: null,
      updatedAt: NOW + HOUR,
    });
    expect(rows.find((row) => row.id === tissue.id)?.storeId).toBe(drugstore);
    expect(await memoryOf("home")).toMatchObject([{ storeId: null }]);
    expect(await rowsOf("others")).toMatchObject([{ id: theirs.id, storeId: othersStore }]);
  });
});
