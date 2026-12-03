import { itemMemoryTable, storeTable } from "@schema";
import { and, asc, db, eq } from "void/db";
import { FALLBACK_PLACEMENT, knownPlacement } from "../shared/placement";
import type { Placement } from "../shared/placement";
import { classifyWithAi } from "./ai/classify";

export type ResolvePlacementInput = {
  groupId: string;
  /** 入力どおりの品目名。AI に送り、覚えた品目の表示名にする。 */
  name: string;
  key: string;
  now: number;
};

/**
 * 追加する品目の売り場・既定の数・単位を決める(設計 §6.5)。覚えた品目 → 辞書 → AI → 「その他」の順。
 * AI が決めたら item_memory に source = ai で入れ、同じグループの同じ品目で AI を2回呼ばない。
 * 同じ品目が同時に追加されて行が先にあれば、その行(人が直した user の行を含む)を上書きしない。
 */
export async function resolvePlacement({
  groupId,
  name,
  key,
  now,
}: ResolvePlacementInput): Promise<Placement> {
  const [[memory], stores] = await Promise.all([
    db
      .select({
        storeId: itemMemoryTable.storeId,
        quantity: itemMemoryTable.quantity,
        unit: itemMemoryTable.unit,
      })
      .from(itemMemoryTable)
      .where(and(eq(itemMemoryTable.groupId, groupId), eq(itemMemoryTable.nameKey, key))),
    db
      .select({
        id: storeTable.id,
        name: storeTable.name,
        kind: storeTable.kind,
        visible: storeTable.visible,
      })
      .from(storeTable)
      .where(eq(storeTable.groupId, groupId))
      .orderBy(asc(storeTable.position), asc(storeTable.createdAt), asc(storeTable.id)),
  ]);
  const known = knownPlacement(key, memory, stores);
  if (known) {
    return known;
  }
  const placement = await classifyWithAi({
    groupId,
    name,
    stores: stores.filter((store) => store.visible),
    now,
  });
  if (!placement) {
    return FALLBACK_PLACEMENT;
  }
  // use_count は0で入れ、続く addItem の batch が1にする。
  await db
    .insert(itemMemoryTable)
    .values({
      groupId,
      nameKey: key,
      displayName: name,
      storeId: placement.storeId,
      quantity: placement.quantity,
      unit: placement.unit,
      source: "ai",
      useCount: 0,
      lastUsedAt: now,
    })
    .onConflictDoNothing();
  return placement;
}
