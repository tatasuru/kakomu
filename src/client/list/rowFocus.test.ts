import { describe, expect, it } from "vite-plus/test";
import { groupToBuy } from "./model";
import { nextRowId } from "./rowFocus";
import { STORES, item } from "./testItems";

const groups = groupToBuy(
  [
    item({ id: "milk", storeId: "super" }),
    item({ id: "egg", storeId: "super", addedAt: 1 }),
    item({ id: "soap", storeId: "drug" }),
  ],
  STORES,
);

describe("nextRowId", () => {
  it("消した行の位置に繰り上がる行を返す。売り場の最後なら、次の売り場の最初の行", () => {
    expect(nextRowId(groups, "egg")).toBe("milk");
    expect(nextRowId(groups, "milk")).toBe("soap");
  });

  it("リストの最後の行なら、1つ上の行を返す", () => {
    expect(nextRowId(groups, "soap")).toBe("milk");
  });

  it("ほかに行が無い・リストに無い品目なら null", () => {
    expect(nextRowId(groupToBuy([item({ id: "milk" })], STORES), "milk")).toBeNull();
    expect(nextRowId(groups, "gone")).toBeNull();
  });
});
