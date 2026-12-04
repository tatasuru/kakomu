import type { Unit } from "./units";

/** 品目の状態(設計 §5.1 の item.status)。 */
export const ITEM_STATUSES = ["to_buy", "purchased"] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** 売り場を決めたもの(設計 §5.1 の item.assigned_by)。 */
export const ASSIGNED_BY = ["memory", "dictionary", "ai", "user", "fallback"] as const;

export type AssignedBy = (typeof ASSIGNED_BY)[number];

/** 覚えた品目を書いたもの(設計 §5.1 の item_memory.source)。`user` の行は AI で上書きしない(F-5.5)。 */
export const MEMORY_SOURCES = ["ai", "user"] as const;

export type MemorySource = (typeof MEMORY_SOURCES)[number];

/** API が返す品目の行(設計 §5.1 の item)。時刻は UTC の Unix ミリ秒。 */
export type Item = {
  id: string;
  name: string;
  nameKey: string;
  quantity: number;
  unit: Unit;
  storeId: string | null;
  status: ItemStatus;
  dishName: string | null;
  assignedBy: AssignedBy;
  addedBy: string | null;
  addedAt: number;
  purchasedBy: string | null;
  purchasedAt: number | null;
  deletedAt: number | null;
  updatedAt: number;
  /** 最後に頼まれた依頼(docs/specs/web-push.md)。頼まれていなければ null。 */
  requestId: string | null;
};

/** API が返す覚えた品目(設計 §5.1 の item_memory)。グループは URL で決まるので持たない。 */
export type ItemMemory = {
  nameKey: string;
  displayName: string;
  storeId: string | null;
  quantity: number;
  unit: Unit;
  source: MemorySource;
  useCount: number;
  lastUsedAt: number;
};

/**
 * 直近に買った品目を、nameKey ごとに数えたもの(設計 §6.7)。「よく買うもの」の並びに、覚えた品目と合わせて使う。
 * name はいちばん最近買った行の名前。
 */
export type PurchaseCount = {
  nameKey: string;
  name: string;
  count: number;
  lastPurchasedAt: number;
};
