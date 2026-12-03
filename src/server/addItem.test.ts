import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { QUANTITY_MAX } from "../shared/units";
import { addItem } from "./addItem";
import { deleteItem } from "./items";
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

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

let supermarket: string;
let drugstore: string;

beforeEach(async () => {
  ({ supermarket, drugstore } = await resetItemRows());
});

describe("addItem: 売り場と数", () => {
  it("辞書の品目は、同じ種類の売り場に辞書の数・単位で入れ、作った人と時刻をサーバーが入れる", async () => {
    expect(itemOf(await add("ぎゅうにゅう"))).toMatchObject({
      name: "ぎゅうにゅう",
      quantity: 1,
      unit: "本",
      storeId: supermarket,
      status: "to_buy",
      assignedBy: "dictionary",
      addedBy: "tatsu",
      addedAt: NOW,
      purchasedBy: null,
      deletedAt: null,
      updatedAt: NOW,
    });
  });

  it("覚えた品目にも辞書にも無ければ「その他」・1・単位なし", async () => {
    expect(itemOf(await add("低脂肪乳"))).toMatchObject({
      storeId: null,
      quantity: 1,
      unit: "",
      assignedBy: "fallback",
    });
  });

  it("入力の数と単位を既定より先に使い、「×N」を掛ける。上限で止める", async () => {
    expect(itemOf(await add("豚こま", { quantity: 300, unit: "g" }))).toMatchObject({
      quantity: 300,
      unit: "g",
    });
    expect(itemOf(await add("トマト", { multiplier: 2 }))).toMatchObject({
      quantity: 6,
      unit: "個",
    });
    expect(itemOf(await add("ネジ", { quantity: 500, multiplier: 99 })).quantity).toBe(
      QUANTITY_MAX,
    );
  });

  it("人が売り場を移した品目は、次の追加から覚えた売り場に入れる", async () => {
    const first = itemOf(await add("牛乳"));
    await update(first.id, { storeId: drugstore });
    await update(first.id, { status: "purchased" });

    expect(itemOf(await add("ミルク"))).toMatchObject({
      storeId: drugstore,
      assignedBy: "memory",
    });
  });
});

describe("addItem: まとめと送り直し", () => {
  it("同じ品目・同じ単位の買うものがあれば、行を増やさずに数を足す", async () => {
    const first = itemOf(await add("牛乳"));
    const merged = itemOf(await add("ミルク", { multiplier: 2 }));

    expect(merged).toMatchObject({ id: first.id, name: "牛乳", quantity: 3 });
    expect(await rowsOf("home")).toHaveLength(1);
  });

  it("単位が違えば別の行にする", async () => {
    await add("牛乳");
    await add("牛乳", { quantity: 1, unit: "L" });

    expect(await rowsOf("home")).toHaveLength(2);
  });

  it("同じ要求を送り直しても、行も数も増やさない(まとめた追加も)", async () => {
    const first = itemOf(await add("牛乳"));
    const input = {
      groupId: "home",
      userId: "tatsu",
      request: { id: crypto.randomUUID(), name: "牛乳" },
      now: NOW,
    };

    await addItem(input);
    const retried = itemOf(await addItem(input));

    expect(retried).toMatchObject({ id: first.id, quantity: 2 });
    expect(await rowsOf("home")).toHaveLength(1);
  });

  it("同じ要求が同時に届いても、行は1つで数も1回分", async () => {
    const input = {
      groupId: "home",
      userId: "tatsu",
      request: { id: crypto.randomUUID(), name: "牛乳" },
      now: NOW,
    };

    const results = await Promise.all([addItem(input), addItem(input)]);

    expect(results.map((result) => itemOf(result).quantity)).toEqual([1, 1]);
    expect(await rowsOf("home")).toHaveLength(1);
  });

  it("別の要求で同じ品目が同時に届いたら、1つの行にまとめる", async () => {
    await Promise.all([add("牛乳"), add("ミルク")]);

    expect(await rowsOf("home")).toMatchObject([{ quantity: 2 }]);
  });

  it("買った・消した品目にはまとめず、新しい行にする", async () => {
    const bought = itemOf(await add("牛乳"));
    await update(bought.id, { status: "purchased" });
    const removed = itemOf(await add("卵"));
    await deleteItem("home", removed.id, NOW);

    expect(itemOf(await add("牛乳")).id).not.toBe(bought.id);
    expect(itemOf(await add("卵")).id).not.toBe(removed.id);
  });

  it("覚えた品目があれば、追加した回数・時刻・名前を更新する", async () => {
    const first = itemOf(await add("牛乳"));
    await update(first.id, { quantity: 2, unit: "本" });

    await add("ミルク", {}, "home", NOW + HOUR);

    expect(await memoryOf("home")).toMatchObject([
      { displayName: "ミルク", useCount: 2, lastUsedAt: NOW + HOUR },
    ]);
  });
});

describe("addItem: ほかのグループ", () => {
  it("ほかのグループの品目と同じ id で追加すると 409 にし、その行を返さず書き換えない", async () => {
    const theirs = itemOf(await add("牛乳", {}, "others"));

    const result = await addItem({
      groupId: "home",
      userId: "tatsu",
      request: { id: theirs.id, name: "牛乳", quantity: 5 },
      now: NOW + HOUR,
    });

    expect(result).toEqual({ ok: false, reason: "id_conflict" });
    expect(await rowsOf("home")).toEqual([]);
    expect(await rowsOf("others")).toMatchObject([{ id: theirs.id, quantity: 1, updatedAt: NOW }]);
  });
});
