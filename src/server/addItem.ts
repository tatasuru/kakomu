import { organizationTable } from "@auth-schema";
import { itemAddTable, itemMemoryTable, itemTable } from "@schema";
import { and, asc, db, eq, isNull, notExists, sql } from "void/db";
import type { SQL } from "void/db";
import { nameKey } from "../shared/normalize";
import { addedAmount } from "../shared/placement";
import type { AddItemRequest } from "../shared/schemas";
import { QUANTITY_MAX } from "../shared/units";
import { resolvePlacement } from "./classify";
import { WRITTEN_COLUMNS, publishItems } from "./items";
import type { ItemResult } from "./items";

/** insert ... select に入れる値。列の名前を付ける。 */
function value<T>(v: T | null, name: string): SQL.Aliased<T> {
  return sql<T>`${v}`.as(name);
}

/** 追加の要求の id で、既に入った品目を引く(グループの今の liveEpoch 付き)。ほかのグループの要求と品目は見ない。 */
async function addedItem(groupId: string, requestId: string) {
  const [item] = await db
    .select(WRITTEN_COLUMNS)
    .from(itemAddTable)
    .innerJoin(itemTable, eq(itemTable.id, itemAddTable.itemId))
    .where(
      and(
        eq(itemAddTable.id, requestId),
        eq(itemAddTable.groupId, groupId),
        eq(itemTable.groupId, groupId),
      ),
    );
  return item;
}

export type AddItemInput = {
  groupId: string;
  userId: string;
  request: AddItemRequest;
  now: number;
  /** 操作した画面の id。その画面は自分の通知を無視する。 */
  clientId?: string | null;
};

/**
 * 品目を追加する(F-3.1・F-4)。同じ要求の id が既に入っていれば、その品目を返す(送り直しで二重にしない。設計 §6.6)。
 * 同じグループに name_key と単位が同じ買うものがあれば、行を増やさずに数を足す(F-4.4)。
 *
 * まとめ・新しい行・要求の記録・覚えた品目の回数を1つの batch で書く。まとめる先があるかを SQL の条件で決めるので、
 * 同じ品目が同時に追加されても行は1つになる。要求の id(item_add)か品目の id(item)が主キーで当たったら、
 * 同じ要求が同時に入ったか、ほかのグループが同じ id を使っている。前者はその品目を返し、後者は 409 にする。
 * onConflictDoUpdate は使わない(ほかのグループの行を書き換えるため。設計 §6.6)。
 */
export async function addItem({
  groupId,
  userId,
  request,
  now,
  clientId = null,
}: AddItemInput): Promise<ItemResult> {
  const existing = await addedItem(groupId, request.id);
  if (existing) {
    const { liveEpoch: _, ...item } = existing;
    return { ok: true, item };
  }

  const key = nameKey(request.name);
  const placement = await resolvePlacement({ groupId, name: request.name, key, now });
  const { quantity, unit } = addedAmount(request, placement);
  const sameItem = and(
    eq(itemTable.groupId, groupId),
    eq(itemTable.nameKey, key),
    eq(itemTable.unit, unit),
    eq(itemTable.status, "to_buy"),
    isNull(itemTable.deletedAt),
  );
  const firstSameItem = db
    .select({ id: itemTable.id })
    .from(itemTable)
    .where(sameItem)
    .orderBy(asc(itemTable.addedAt), asc(itemTable.id))
    .limit(1);

  try {
    await db.batch([
      db
        .update(itemTable)
        .set({
          quantity: sql`min(${itemTable.quantity} + ${quantity}, ${QUANTITY_MAX})`,
          updatedAt: now,
        })
        .where(and(eq(itemTable.groupId, groupId), sql`${itemTable.id} = (${firstSameItem})`)),
      db.insert(itemTable).select(
        db
          .select({
            id: value(request.id, "id"),
            groupId: organizationTable.id,
            name: value(request.name, "name"),
            nameKey: value(key, "name_key"),
            quantity: value(quantity, "quantity"),
            unit: value(unit, "unit"),
            storeId: value(placement.storeId, "store_id"),
            status: value("to_buy" as const, "status"),
            dishName: value<string>(null, "dish_name"),
            assignedBy: value(placement.assignedBy, "assigned_by"),
            addedBy: value(userId, "added_by"),
            addedAt: value(now, "added_at"),
            purchasedBy: value<string>(null, "purchased_by"),
            purchasedAt: value<number>(null, "purchased_at"),
            deletedAt: value<number>(null, "deleted_at"),
            updatedAt: value(now, "updated_at"),
            requestId: value<string>(null, "request_id"),
          })
          .from(organizationTable)
          .where(
            and(
              eq(organizationTable.id, groupId),
              notExists(db.select({ id: itemTable.id }).from(itemTable).where(sameItem)),
            ),
          ),
      ),
      db.insert(itemAddTable).select(
        db
          .select({
            id: value(request.id, "id"),
            groupId: itemTable.groupId,
            itemId: itemTable.id,
            createdAt: value(now, "created_at"),
            dishLogId: value<string>(null, "dish_log_id"),
          })
          .from(itemTable)
          .where(sql`${itemTable.id} = (${firstSameItem})`),
      ),
      db
        .update(itemMemoryTable)
        .set({
          displayName: request.name,
          useCount: sql`${itemMemoryTable.useCount} + 1`,
          lastUsedAt: now,
        })
        .where(and(eq(itemMemoryTable.groupId, groupId), eq(itemMemoryTable.nameKey, key))),
    ]);
  } catch (error) {
    if (!isPrimaryKeyConflict(error)) {
      throw error;
    }
  }

  const added = await addedItem(groupId, request.id);
  if (!added) {
    return { ok: false, reason: "id_conflict" };
  }
  const [item] = await publishItems(groupId, [added], clientId);
  return { ok: true, item };
}

/** 主キーの衝突か。画面がつくった id の行(品目・追加の要求・料理からの要求)が、もうあるとき。 */
export function isPrimaryKeyConflict(error: unknown): boolean {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (/UNIQUE constraint failed: (item|item_add|dish_log)\.id/.test(e.message)) {
      return true;
    }
  }
  return false;
}
