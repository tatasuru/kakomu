import type { ItemMemory } from "./items";
import { dictionaryEntry } from "./normalize";
import type { StoreKind } from "./stores";
import type { Unit } from "./units";

/** 売り場の決め方に要る、売り場の値。リストに並べる順(position 順)で渡す。 */
export type PlacementStore = { id: string; kind: StoreKind | null; visible: boolean };

/** 品目の行き先と既定の数・単位。storeId が null なら「その他」。 */
export type Placement = {
  storeId: string | null;
  quantity: number;
  unit: Unit;
  assignedBy: "memory" | "dictionary" | "ai" | "fallback";
};

/** どれにも当たらず、AI も使えないときの行き先(設計 §6.5 の 4)。 */
export const FALLBACK_PLACEMENT: Placement = {
  storeId: null,
  quantity: 1,
  unit: "",
  assignedBy: "fallback",
};

/**
 * 覚えた品目と辞書で行き先を決める(設計 §6.5 の 1・2)。どちらにも無ければ null。
 * 画面(追加した瞬間の行の置き場所)とサーバー(resolvePlacement)の両方で使う。
 * 辞書の品目は、同じ種類で表示中の売り場のうち先頭のものに入れる。無ければ「その他」で、数と単位は辞書のもの。
 */
export function knownPlacement(
  key: string,
  memory: Pick<ItemMemory, "storeId" | "quantity" | "unit"> | undefined,
  stores: ReadonlyArray<PlacementStore>,
): Placement | null {
  if (memory) {
    return {
      storeId: memory.storeId,
      quantity: memory.quantity,
      unit: memory.unit,
      assignedBy: "memory",
    };
  }
  const entry = dictionaryEntry(key);
  if (!entry) {
    return null;
  }
  const store = stores.find((s) => s.visible && s.kind === entry.kind);
  return {
    storeId: store?.id ?? null,
    quantity: entry.quantity,
    unit: entry.unit,
    assignedBy: "dictionary",
  };
}

/**
 * リストで品目を出す売り場(設計 §6.1)。非表示の売り場と、グループに無い売り場の品目は「その他」(null)に出す。
 * item.store_id は書き換えないので、売り場を表示に戻せば品目も戻る。
 */
export function shownStoreId(
  storeId: string | null,
  stores: ReadonlyArray<Pick<PlacementStore, "id" | "visible">>,
): string | null {
  return stores.some((store) => store.id === storeId && store.visible) ? storeId : null;
}
