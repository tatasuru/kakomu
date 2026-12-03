import { describe, expect, it } from "vite-plus/test";
import type { ItemMemory, PurchaseCount } from "../../shared/items";
import { nameKey } from "../../shared/normalize";
import { suggestItems } from "./suggest";
import type { SuggestSource } from "./suggest";
import { NOW, STORES, item } from "./testItems";

const DAY = 24 * 60 * 60 * 1000;

function memory(name: string, overrides: Partial<ItemMemory> = {}): ItemMemory {
  return {
    nameKey: nameKey(name),
    displayName: name,
    storeId: "super",
    quantity: 1,
    unit: "",
    source: "user",
    useCount: 1,
    lastUsedAt: NOW,
    ...overrides,
  };
}

function purchase(name: string, count: number, lastPurchasedAt = NOW): PurchaseCount {
  return { nameKey: nameKey(name), name, count, lastPurchasedAt };
}

function source(overrides: Partial<SuggestSource> = {}): SuggestSource {
  return { memory: [], purchases: [], items: [], stores: STORES, ...overrides };
}

const names = (query: string, from: SuggestSource) =>
  suggestItems(query, from).map((suggestion) => suggestion.name);

describe("suggestItems: 何も打っていないとき(よく買うもの)", () => {
  it("覚えた品目と直近に買った品目を、回数の多い順・最近の順に並べる。辞書は出さない", () => {
    const from = source({
      memory: [memory("食パン", { useCount: 2 }), memory("洗剤", { useCount: 5 })],
      purchases: [purchase("卵", 3, NOW - DAY), purchase("バナナ", 3, NOW)],
    });

    expect(names("", from)).toEqual(["洗剤", "バナナ", "卵", "食パン"]);
  });

  it("覚えた品目と買った回数が同じ品目にあれば、1つにまとめて多いほうの回数で並べる", () => {
    const from = source({
      memory: [memory("牛乳", { useCount: 1 }), memory("食パン", { useCount: 2 })],
      purchases: [purchase("ぎゅうにゅう", 4)],
    });

    expect(names("", from)).toEqual(["牛乳", "食パン"]);
  });

  it("いま買うものに入っている品目は除く。購入済みの品目は残す", () => {
    const from = source({
      purchases: [purchase("卵", 3), purchase("牛乳", 2)],
      items: [
        item({ id: "a", nameKey: nameKey("卵") }),
        item({ id: "b", nameKey: nameKey("牛乳"), status: "purchased" }),
      ],
    });

    expect(names("", from)).toEqual(["牛乳"]);
  });

  it("空白だけの入力は、何も打っていないのと同じに扱う", () => {
    expect(names("  ", source({ purchases: [purchase("卵", 1)] }))).toEqual(["卵"]);
  });

  it("最大8件", () => {
    const purchases = Array.from({ length: 12 }, (_, i) => purchase(`品目${i}`, 12 - i));

    expect(names("", source({ purchases }))).toHaveLength(8);
  });
});

describe("suggestItems: 打っているとき", () => {
  it("前方一致を部分一致より先に出す", () => {
    const from = source({
      memory: [memory("無調整豆乳", { useCount: 9 }), memory("豆乳", { useCount: 1 })],
    });

    expect(names("豆乳", from)).toEqual(["豆乳", "無調整豆乳"]);
  });

  it("同じ一致なら回数の多い順で、辞書だけの品目はその後ろ", () => {
    const from = source({ memory: [memory("牛すじ", { useCount: 3 })] });

    const [first, ...rest] = names("牛", from);

    expect(first).toBe("牛すじ");
    expect(rest).toEqual(expect.arrayContaining(["牛こま", "牛乳"]));
  });

  it("カタカナ・ひらがな・全角半角の違いをそろえ、辞書の読みでも当てる", () => {
    expect(names("ギュウニュ", source())).toEqual(["牛乳"]);
    expect(names("たまね", source())).toEqual(["玉ねぎ"]);
    expect(names("ﾊﾞﾅﾅ", source({ purchases: [purchase("バナナ", 1)] }))).toEqual(["バナナ"]);
  });

  it("いま買うものに入っている品目も出し、inList にする", () => {
    const from = source({ items: [item({ id: "a", nameKey: nameKey("牛乳") })] });

    expect(suggestItems("牛乳", from)).toEqual([
      {
        key: nameKey("牛乳"),
        name: "牛乳",
        amount: { quantity: 1, unit: "本" },
        storeName: "スーパー",
        inList: true,
      },
    ]);
  });

  it("売り場と数は覚えた品目を辞書より優先し、どちらにも無ければ null(AI が決める)", () => {
    const from = source({
      memory: [memory("牛乳", { storeId: "drug", quantity: 2, unit: "L" })],
      purchases: [purchase("手作りパン", 2)],
    });

    expect(suggestItems("牛乳", from)[0]).toMatchObject({
      amount: { quantity: 2, unit: "L" },
      storeName: "ドラッグストア",
    });
    expect(suggestItems("手作り", from)[0]).toMatchObject({ amount: null, storeName: null });
  });

  it("非表示の売り場の品目は「その他」と出す", () => {
    const from = source({ memory: [memory("電池", { storeId: "hidden" })] });

    expect(suggestItems("電池", from)[0]?.storeName).toBe("その他");
  });

  it("当たらなければ空", () => {
    expect(names("zzz", source())).toEqual([]);
  });

  it("最大8件", () => {
    expect(names("あ", source())).toHaveLength(8);
  });
});
