import { describe, expect, it } from "vite-plus/test";
import type { Ingredient } from "../../shared/dish";
import { nameKey } from "../../shared/normalize";
import { bulkRequest, isPicked, pickRows } from "./model";

// JST の 2026-12-01 20:00。
const DEC_1 = Date.parse("2026-12-01T11:00:00Z");

function ingredient(name: string, extra: Partial<Ingredient> = {}): Ingredient {
  return {
    name,
    amount: "1個",
    buyQuantity: 1,
    buyUnit: "個",
    store: "スーパー",
    kind: "ingredient",
    optional: false,
    ...extra,
  };
}

describe("pickRows", () => {
  it("材料は付け、調味料は外して出す。買う数と料理の量を出す", () => {
    const rows = pickRows(
      [
        ingredient("じゃがいも", { amount: "中3個", buyQuantity: 3 }),
        ingredient("しょうゆ", { kind: "seasoning", amount: "大さじ2", buyUnit: "本" }),
      ],
      [],
    );

    expect(rows).toEqual([
      expect.objectContaining({
        name: "じゃがいも",
        buy: "3個",
        amount: "中3個",
        checkedAtFirst: true,
      }),
      expect.objectContaining({ name: "しょうゆ", buy: "1本", checkedAtFirst: false }),
    ]);
  });

  it("最近買った品目は外し、日付を添える。名前の書き方が違っても同じ品目とみなす", () => {
    const rows = pickRows(
      [ingredient("玉ねぎ"), ingredient("醤油", { kind: "seasoning" })],
      [
        { nameKey: nameKey("たまねぎ"), purchasedAt: DEC_1 },
        { nameKey: nameKey("醤油"), purchasedAt: DEC_1 },
      ],
    );

    expect(rows.map((row) => [row.checkedAtFirst, row.notes])).toEqual([
      [false, ["12月1日 購入・残ってるかも"]],
      [false, ["12月1日 購入・家にあるかも"]],
    ]);
  });

  it("なくても作れる材料には添える", () => {
    expect(pickRows([ingredient("さやいんげん", { optional: true })], [])[0]?.notes).toEqual([
      "なくても作れます",
    ]);
  });

  it("流れてくる途中は、名前と種類が届いた品だけを出す。買う数は届いてから出す", () => {
    const rows = pickRows(
      [
        { name: "じゃがいも", amount: "中3個", kind: "ingredient" },
        { name: "にんじ", amount: "1本", buyQuantity: 1, buyUnit: "本" },
        undefined,
      ],
      [],
    );

    expect(rows).toEqual([expect.objectContaining({ index: 0, name: "じゃがいも", buy: "" })]);
  });

  it("買う数は0.5刻みに切り上げ、0以下は1にする", () => {
    const rows = pickRows(
      [
        ingredient("豚こま", { buyQuantity: 1.2, buyUnit: "パック" }),
        ingredient("塩", { buyQuantity: 0 }),
      ],
      [],
    );

    expect(rows.map((row) => row.buy)).toEqual(["1.5パック", "1個"]);
  });
});

describe("isPicked", () => {
  it("押した行はその値、押していない行ははじめの値", () => {
    const [potato, soy] = pickRows(
      [ingredient("じゃがいも"), ingredient("しょうゆ", { kind: "seasoning" })],
      [],
    );
    const toggled = new Map([[1, true]]);

    expect([isPicked(potato, toggled), isPicked(soy, toggled)]).toEqual([true, true]);
  });
});

describe("bulkRequest", () => {
  it("選んだ行だけを送り、売り場の名前を id に戻す。「その他」と一覧に無い名前は売り場なし", () => {
    const body = bulkRequest({
      id: "req",
      itemIds: ["a", "b", "c", "d"],
      dishName: "肉じゃが",
      servings: 2,
      ingredients: [
        ingredient("じゃがいも", { buyQuantity: 3 }),
        ingredient("しょうゆ"),
        ingredient("しらたき", { store: "その他", buyUnit: "袋" }),
        ingredient("牛こま肉", { store: "ネット通販", buyQuantity: 200, buyUnit: "g" }),
      ],
      picked: new Set([0, 2, 3]),
      stores: [{ id: "s1", name: "スーパー" }],
    });

    expect(body).toEqual({
      id: "req",
      dishName: "肉じゃが",
      servings: 2,
      items: [
        { id: "a", name: "じゃがいも", quantity: 3, unit: "個", storeId: "s1" },
        { id: "c", name: "しらたき", quantity: 1, unit: "袋", storeId: null },
        { id: "d", name: "牛こま肉", quantity: 200, unit: "g", storeId: null },
      ],
    });
  });
});
