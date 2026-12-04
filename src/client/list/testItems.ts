import type { Item } from "../../shared/items";
import type { ListStore } from "./model";

/** テスト専用。リストの画面のテストの共通の値。 */
export const NOW = Date.parse("2026-12-03T03:00:00Z");

/** スーパーとドラッグストアは表示中、100円ショップは非表示。 */
export const STORES: Array<ListStore> = [
  { id: "super", name: "スーパー", kind: "supermarket", visible: true },
  { id: "drug", name: "ドラッグストア", kind: "drugstore", visible: true },
  { id: "hidden", name: "100円ショップ", kind: "hundred_yen", visible: false },
];

/** 買うものの品目。名前と nameKey は id と同じ、売り場は「その他」。 */
export function item(overrides: Partial<Item> & Pick<Item, "id">): Item {
  return {
    name: overrides.id,
    nameKey: overrides.id,
    quantity: 1,
    unit: "",
    storeId: null,
    status: "to_buy",
    dishName: null,
    assignedBy: "user",
    addedBy: "tatsu",
    addedAt: NOW,
    purchasedBy: null,
    purchasedAt: null,
    deletedAt: null,
    updatedAt: NOW,
    requestId: null,
    ...overrides,
  };
}
