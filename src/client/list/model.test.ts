import { describe, expect, it } from "vite-plus/test";
import type { Item, ItemMemory } from "../../shared/items";
import {
  aiPlacementMessage,
  formatQuantity,
  groupToBuy,
  moveTargets,
  predictAdd,
  purchasedItems,
  quantityForUnit,
  shownStoreName,
  storeHeadingEn,
} from "./model";
import { NOW, STORES, item } from "./testItems";

const groupNames = (items: Array<Item>) =>
  groupToBuy(items, STORES).map((group) => [group.name, group.items.map((i) => i.id)]);

describe("groupToBuy", () => {
  it("売り場の並びの順にまとめ、「その他」を最後に置く。品目の無い売り場は出さない", () => {
    const items = [
      item({ id: "other", storeId: null }),
      item({ id: "soap", storeId: "drug" }),
      item({ id: "milk", storeId: "super" }),
    ];
    expect(groupNames(items)).toEqual([
      ["スーパー", ["milk"]],
      ["ドラッグストア", ["soap"]],
      ["その他", ["other"]],
    ]);
  });

  it("非表示の売り場と、グループに無い売り場の品目は「その他」に入る", () => {
    const items = [
      item({ id: "cup", storeId: "hidden" }),
      item({ id: "gone", storeId: "deleted" }),
    ];
    expect(groupNames(items)).toEqual([["その他", ["cup", "gone"]]]);
  });

  it("売り場の中は追加した順。購入済みは入れない", () => {
    const items = [
      item({ id: "late", storeId: "super", addedAt: NOW + 2 }),
      item({ id: "early", storeId: "super", addedAt: NOW + 1 }),
      item({ id: "bought", storeId: "super", status: "purchased", purchasedAt: NOW }),
    ];
    expect(groupNames(items)).toEqual([["スーパー", ["early", "late"]]]);
  });
});

describe("storeHeadingEn", () => {
  it("初期の売り場は種類の英字、「その他」は OTHERS、自分で足した売り場は無し", () => {
    expect(storeHeadingEn({ storeId: "super", kind: "supermarket" })).toBe("SUPERMARKET");
    expect(storeHeadingEn({ storeId: null, kind: null })).toBe("OTHERS");
    expect(storeHeadingEn({ storeId: "mine", kind: null })).toBeNull();
  });
});

describe("purchasedItems", () => {
  it("購入済みだけを、新しく買った順に返す", () => {
    const items = [
      item({ id: "first", status: "purchased", purchasedAt: NOW + 1 }),
      item({ id: "toBuy" }),
      item({ id: "second", status: "purchased", purchasedAt: NOW + 2 }),
    ];
    expect(purchasedItems(items).map((i) => i.id)).toEqual(["second", "first"]);
  });
});

describe("moveTargets と shownStoreName", () => {
  it("いま出している売り場を除いた、表示中の売り場と「その他」", () => {
    const targets = moveTargets(item({ id: "milk", storeId: "super" }), STORES);
    expect(targets.map((target) => target.name)).toEqual(["ドラッグストア", "その他"]);
  });

  it("非表示の売り場の品目は「その他」に出ているので、「その他」は行き先に入らない", () => {
    const cup = item({ id: "cup", storeId: "hidden" });
    expect(shownStoreName(cup, STORES)).toBe("その他");
    expect(moveTargets(cup, STORES).map((target) => target.storeId)).toEqual(["super", "drug"]);
  });
});

describe("formatQuantity と quantityForUnit", () => {
  it("数と単位をつなげる。単位が無ければ数だけ", () => {
    expect(formatQuantity(200, "g")).toBe("200g");
    expect(formatQuantity(1.5, "kg")).toBe("1.5kg");
    expect(formatQuantity(3, "")).toBe("3");
  });

  it("増減の幅が同じ単位なら数を残し、違えばその単位の1回分にする", () => {
    expect(quantityForUnit(3, "個", "本")).toBe(3);
    expect(quantityForUnit(1.5, "kg", "L")).toBe(1.5);
    expect(quantityForUnit(3, "個", "g")).toBe(100);
    expect(quantityForUnit(300, "g", "パック")).toBe(1);
    expect(quantityForUnit(300, "g", "kg")).toBe(1);
  });
});

describe("predictAdd", () => {
  const memory: Array<ItemMemory> = [
    {
      nameKey: "豚こま",
      displayName: "豚こま",
      storeId: "drug",
      quantity: 300,
      unit: "g",
      source: "user",
      useCount: 2,
      lastUsedAt: NOW,
    },
  ];
  const context = (items: Array<Item> = []) => ({ items, memory, stores: STORES, now: NOW });

  it("辞書の品目は、同じ種類の売り場に、辞書の数と単位で「×N」を掛けて出す", () => {
    const { row, merged } = predictAdd({ id: "new", name: "牛乳", multiplier: 2 }, context());
    expect(merged).toBe(false);
    expect(row).toMatchObject({ id: "new", storeId: "super", quantity: 2, unit: "本" });
  });

  it("覚えた品目は、覚えた売り場と数と単位で出す。入力の数があればそれを使う", () => {
    const { row } = predictAdd({ id: "new", name: "豚こま", quantity: 200 }, context());
    expect(row).toMatchObject({ storeId: "drug", quantity: 200, unit: "g" });
  });

  it("どれにも当たらなければ「その他」に数1・単位なしで出す", () => {
    const { row } = predictAdd({ id: "new", name: "謎の品" }, context());
    expect(row).toMatchObject({ storeId: null, quantity: 1, unit: "", assignedBy: "fallback" });
  });

  it("同じ品目・同じ単位の買うものがあれば、その行に足す。単位が違えば新しい行", () => {
    const milk = item({ id: "milk", name: "牛乳", nameKey: "牛乳", quantity: 1, unit: "本" });
    const merged = predictAdd({ id: "new", name: "ぎゅうにゅう" }, context([milk]));
    expect(merged).toMatchObject({ merged: true, added: 1, row: { id: "milk", quantity: 2 } });

    const other = predictAdd({ id: "new", name: "牛乳", quantity: 1, unit: "L" }, context([milk]));
    expect(other).toMatchObject({ merged: false, row: { id: "new", unit: "L" } });
  });

  it("購入済みの同じ品目にはまとめない", () => {
    const bought = item({ id: "milk", nameKey: "牛乳", unit: "本", status: "purchased" });
    expect(predictAdd({ id: "new", name: "牛乳" }, context([bought])).merged).toBe(false);
  });
});

describe("aiPlacementMessage", () => {
  it("AI が決めた新しい行なら、売り場の名前を出す", () => {
    const saved = item({ id: "soap", name: "ハンドソープ", storeId: "drug", assignedBy: "ai" });
    expect(aiPlacementMessage("soap", saved, STORES)).toBe(
      "「ハンドソープ」はAIが判定:ドラッグストア",
    );
  });

  it("AI が「その他」を選んだら「その他」と出す", () => {
    const saved = item({ id: "spice", name: "謎のスパイス", assignedBy: "ai" });
    expect(aiPlacementMessage("spice", saved, STORES)).toBe("「謎のスパイス」はAIが判定:その他");
  });

  it("まとめた行(返事の id が違う)には出さない", () => {
    const saved = item({ id: "earlier", assignedBy: "ai" });
    expect(aiPlacementMessage("new-id", saved, STORES)).toBeNull();
  });

  it("辞書・覚えた品目・その他で決めた行と、失敗には出さない", () => {
    for (const assignedBy of ["dictionary", "memory", "fallback", "user"] as const) {
      expect(aiPlacementMessage("x", item({ id: "x", assignedBy }), STORES)).toBeNull();
    }
    expect(aiPlacementMessage("x", undefined, STORES)).toBeNull();
  });
});
