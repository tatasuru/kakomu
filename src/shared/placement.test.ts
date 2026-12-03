import { describe, expect, it } from "vite-plus/test";
import { nameKey } from "./normalize";
import { knownPlacement, shownStoreId } from "./placement";
import type { PlacementStore } from "./placement";

const stores: Array<PlacementStore> = [
  { id: "super-hidden", kind: "supermarket", visible: false },
  { id: "drug", kind: "drugstore", visible: true },
  { id: "super", kind: "supermarket", visible: true },
  { id: "yaoya", kind: null, visible: true },
];

describe("knownPlacement", () => {
  it("覚えた品目があれば、辞書より先にその売り場・数・単位にする", () => {
    const memory = { storeId: "yaoya", quantity: 2, unit: "本" as const };

    expect(knownPlacement(nameKey("牛乳"), memory, stores)).toEqual({
      storeId: "yaoya",
      quantity: 2,
      unit: "本",
      assignedBy: "memory",
    });
  });

  it("辞書の品目は、同じ種類で表示中の売り場のうち先頭に入れ、辞書の数と単位にする", () => {
    expect(knownPlacement(nameKey("ぎゅうにゅう"), undefined, stores)).toEqual({
      storeId: "super",
      quantity: 1,
      unit: "本",
      assignedBy: "dictionary",
    });
  });

  it("辞書の品目でも、同じ種類の売り場が表示されていなければ「その他」にする", () => {
    const onlyDrug = stores.filter((store) => store.kind !== "supermarket");

    expect(knownPlacement(nameKey("牛乳"), undefined, onlyDrug)).toMatchObject({
      storeId: null,
      assignedBy: "dictionary",
    });
  });

  it("覚えた品目にも辞書にも無ければ null(AI か「その他」に回す)", () => {
    expect(knownPlacement(nameKey("低脂肪乳"), undefined, stores)).toBeNull();
  });
});

describe("shownStoreId", () => {
  it("表示中の売り場はそのまま、非表示とグループに無い売り場と null は「その他」(null)", () => {
    expect(shownStoreId("super", stores)).toBe("super");
    expect(shownStoreId("super-hidden", stores)).toBeNull();
    expect(shownStoreId("another-group", stores)).toBeNull();
    expect(shownStoreId(null, stores)).toBeNull();
  });
});
