import { itemMemoryTable, storeTable } from "@schema";
import { and, asc, db, eq } from "void/db";
import { FALLBACK_PLACEMENT, knownPlacement } from "../shared/placement";
import type { Placement } from "../shared/placement";

/**
 * 追加する品目の売り場・既定の数・単位を決める(設計 §6.5)。覚えた品目 → 辞書 → 「その他」の順。
 * 設計 §6.5 の 3(AI)は P3-1 で、knownPlacement が null のときに FALLBACK_PLACEMENT の手前で呼ぶ。
 */
export async function resolvePlacement(groupId: string, key: string): Promise<Placement> {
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
      .select({ id: storeTable.id, kind: storeTable.kind, visible: storeTable.visible })
      .from(storeTable)
      .where(eq(storeTable.groupId, groupId))
      .orderBy(asc(storeTable.position), asc(storeTable.createdAt), asc(storeTable.id)),
  ]);
  return knownPlacement(key, memory, stores) ?? FALLBACK_PLACEMENT;
}
