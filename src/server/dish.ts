import { dishLogTable, itemAddTable, itemMemoryTable, itemTable } from "@schema";
import { and, db, desc, eq, gte, inArray, isNull, sql } from "void/db";
import type { BulkAddRequest, CookedDish, RecentDish, RecentPurchase } from "../shared/dish";
import type { Item } from "../shared/items";
import { nameKey } from "../shared/normalize";
import { QUANTITY_MAX } from "../shared/units";
import type { Unit } from "../shared/units";
import { isPrimaryKeyConflict } from "./addItem";
import { WRITTEN_COLUMNS, publishItems } from "./items";
import { listStores } from "./stores";

/** 最近つくった料理として出す数(設計 §8.2)。 */
const RECENT_DISHES = 10;

/** 履歴に出す作った料理の数(設計 §5.2)。 */
const COOKED_DISHES = 20;

/** 「最近買った」とみなす期間(設計 §8.2。仮決め)。 */
export const RECENT_PURCHASE_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * 最近つくった料理(F-6.7)。同じ料理名(正規化した dish_key)は、いちばん新しい1つにまとめ、新しい順に10件。
 * id・料理名・人数は bare column で、SQLite は max() の行(いちばん新しい行)の値を返す。
 */
export function recentDishes(groupId: string): Promise<Array<RecentDish>> {
  const createdAt = sql<number>`max(${dishLogTable.createdAt})`;
  return db
    .select({
      id: dishLogTable.id,
      dishName: dishLogTable.dishName,
      servings: dishLogTable.servings,
      createdAt,
    })
    .from(dishLogTable)
    .where(eq(dishLogTable.groupId, groupId))
    .groupBy(dishLogTable.dishKey)
    .orderBy(desc(createdAt))
    .limit(RECENT_DISHES);
}

/**
 * 履歴の作った料理(F-7.3・設計 §5.2)。dish_log を新しい順に20件。同じ料理名もまとめずに1回ずつ出す。
 * 索引 `dish_log_group_id_created_at_idx` の範囲で引く。
 */
export function cookedDishes(groupId: string): Promise<Array<CookedDish>> {
  return db
    .select({
      id: dishLogTable.id,
      dishName: dishLogTable.dishName,
      servings: dishLogTable.servings,
      itemCount: dishLogTable.itemCount,
      createdAt: dishLogTable.createdAt,
    })
    .from(dishLogTable)
    .where(eq(dishLogTable.groupId, groupId))
    .orderBy(desc(dishLogTable.createdAt), desc(dishLogTable.id))
    .limit(COOKED_DISHES);
}

/** 直近14日に買った品目と、nameKey ごとのいちばん新しい購入の時刻(F-6.3)。 */
export function recentPurchases(groupId: string, now: number): Promise<Array<RecentPurchase>> {
  return db
    .select({
      nameKey: itemTable.nameKey,
      purchasedAt: sql<number>`max(${itemTable.purchasedAt})`,
    })
    .from(itemTable)
    .where(
      and(
        eq(itemTable.groupId, groupId),
        gte(itemTable.purchasedAt, now - RECENT_PURCHASE_MS),
        eq(itemTable.status, "purchased"),
        isNull(itemTable.deletedAt),
      ),
    )
    .groupBy(itemTable.nameKey);
}

export type AddDishItemsInput = {
  groupId: string;
  userId: string;
  request: BulkAddRequest;
  now: number;
  /** 操作した画面の id。その画面は自分の通知を無視する。 */
  clientId?: string | null;
};

export type AddDishItemsResult =
  | { ok: true; items: Array<Item> }
  | { ok: false; reason: "unknown_store" | "id_conflict" };

/** batch に渡す1品。同じ name_key・単位の品は1つにまとめてある。 */
type BulkRow = {
  id: string;
  name: string;
  key: string;
  quantity: number;
  unit: Unit;
  storeId: string | null;
  assignedBy: "memory" | "ai";
};

/**
 * 料理からで選んだ品目をまとめてリストに入れ、つくった料理を1行残す(F-6.6・設計 §8.2)。
 * 中身は画面が送るので、売り場がこのグループのものかを確かめ直す。覚えた品目があれば、その売り場を使う(F-5.5)。
 * 同じ要求の id(dish_log の id)が既にあれば、入れた品目を返す(送り直しで二重にしない)。
 *
 * 書き込みは6つの文の batch にまとめ、全部が入るか、どれも入らないかにする。品目ごとに文を並べると25品で100を超え、
 * D1 の Free の「1回の呼び出しで50クエリまで」に当たる。そこで品目を JSON で渡し、json_each で表にして、
 * まとめ(F-4.4)・新しい行・要求の記録・覚えた品目を、addItem と同じ条件の文でまとめて書く。
 */
export async function addDishItems({
  groupId,
  userId,
  request,
  now,
  clientId = null,
}: AddDishItemsInput): Promise<AddDishItemsResult> {
  const ids = request.items.map((item) => item.id);
  if (await dishLogged(groupId, request.id)) {
    const rows = await addedItems(groupId, ids);
    return { ok: true, items: rows.map(({ liveEpoch: _, ...item }) => item) };
  }

  const keyed = request.items.map((item) => ({ ...item, key: nameKey(item.name) }));
  const [stores, memory] = await Promise.all([
    listStores(groupId),
    db
      .select({ nameKey: itemMemoryTable.nameKey, storeId: itemMemoryTable.storeId })
      .from(itemMemoryTable)
      .where(
        and(
          eq(itemMemoryTable.groupId, groupId),
          inArray(
            itemMemoryTable.nameKey,
            keyed.map((item) => item.key),
          ),
        ),
      ),
  ]);
  const storeIds = new Set(stores.map((store) => store.id));
  if (keyed.some((item) => item.storeId !== null && !storeIds.has(item.storeId))) {
    return { ok: false, reason: "unknown_store" };
  }
  const remembered = new Map(memory.map((row) => [row.nameKey, row.storeId]));
  const rows = new Map<string, BulkRow>();
  for (const item of keyed) {
    const same = `${item.key}\u0000${item.unit}`;
    const merged = rows.get(same);
    if (merged) {
      merged.quantity = Math.min(merged.quantity + item.quantity, QUANTITY_MAX);
      continue;
    }
    rows.set(same, {
      id: item.id,
      name: item.name,
      key: item.key,
      quantity: item.quantity,
      unit: item.unit,
      ...(remembered.has(item.key)
        ? { storeId: remembered.get(item.key) ?? null, assignedBy: "memory" }
        : { storeId: item.storeId, assignedBy: "ai" }),
    });
  }

  try {
    await db.batch([
      db.insert(dishLogTable).values({
        id: request.id,
        groupId,
        dishName: request.dishName,
        dishKey: nameKey(request.dishName),
        servings: request.servings,
        itemCount: request.items.length,
        createdBy: userId,
        createdAt: now,
      }),
      ...bulkStatements({
        groupId,
        userId,
        dishName: request.dishName,
        rows: [...rows.values()],
        now,
      }),
    ]);
  } catch (error) {
    if (!isPrimaryKeyConflict(error)) {
      throw error;
    }
    // 同じ要求が同時に入ったなら、その品目を返す。無ければ、ほかのグループが同じ id を使っている。
    if (!(await dishLogged(groupId, request.id))) {
      return { ok: false, reason: "id_conflict" };
    }
  }
  return {
    ok: true,
    items: await publishItems(groupId, await addedItems(groupId, ids), clientId),
  };
}

/**
 * 品目をまとめて入れる5つの文。順番と条件は addItem と同じ(まとめ → 新しい行 → 要求の記録 → 覚えた品目の回数)で、
 * 最後に、覚えていない品目を AI が出したもの(source = ai)として覚える(設計 §8.2)。人が直した行も、先にある ai の行も上書きしない。
 * rows は同じ name_key・単位で重ならないので、1つの文の中で同じ行を2回書かない。
 */
function bulkStatements({
  groupId,
  userId,
  dishName,
  rows,
  now,
}: {
  groupId: string;
  userId: string;
  dishName: string;
  rows: Array<BulkRow>;
  now: number;
}) {
  // 品目の表。drizzle の D1 の batch は、値を持つ db.run(sql) の文を扱えないので、各文の中に副問い合わせで置く。
  const r = sql`(
    select
      json_extract(value, '$.id') as id,
      json_extract(value, '$.name') as name,
      json_extract(value, '$.key') as name_key,
      json_extract(value, '$.quantity') as quantity,
      json_extract(value, '$.unit') as unit,
      json_extract(value, '$.storeId') as store_id,
      json_extract(value, '$.assignedBy') as assigned_by
    from json_each(${JSON.stringify(rows)})
  ) r`;
  // その行と同じ品目の、いちばん先に入った買うもの(F-4.4)。
  const firstSame = sql`(
    select i.id from item i
    where i.group_id = ${groupId} and i.name_key = r.name_key and i.unit = r.unit
      and i.status = 'to_buy' and i.deleted_at is null
    order by i.added_at, i.id
    limit 1
  )`;
  return [
    db
      .update(itemTable)
      .set({
        quantity: sql`min(item.quantity + (
          select r.quantity from ${r} where r.name_key = item.name_key and r.unit = item.unit
        ), ${QUANTITY_MAX})`,
        dishName: sql`coalesce(item.dish_name, ${dishName})`,
        updatedAt: now,
      })
      .where(sql`item.group_id = ${groupId} and item.id in (select ${firstSame} from ${r})`),
    // 列の並びは item 表の定義の順。
    db.insert(itemTable).select(sql`
      select r.id, o.id, r.name, r.name_key, r.quantity, r.unit, r.store_id, 'to_buy', ${dishName},
        r.assigned_by, ${userId}, ${now}, null, null, null, ${now}, null
      from ${r} join organization o on o.id = ${groupId}
      where ${firstSame} is null`),
    db.insert(itemAddTable).select(sql`
      select r.id, ${groupId}, ${firstSame}, ${now} from ${r}
      where ${firstSame} is not null`),
    db
      .update(itemMemoryTable)
      .set({
        displayName: sql`(select r.name from ${r} where r.name_key = item_memory.name_key limit 1)`,
        useCount: sql`item_memory.use_count + 1`,
        lastUsedAt: now,
      })
      .where(
        sql`item_memory.group_id = ${groupId} and item_memory.name_key in (select r.name_key from ${r})`,
      ),
    // where true は、SQLite が insert ... select の後の on conflict を読み違えないために要る。
    db
      .insert(itemMemoryTable)
      .select(sql`
        select ${groupId}, r.name_key, r.name, r.store_id, r.quantity, r.unit, 'ai', 1, ${now}
        from ${r} where true`)
      .onConflictDoNothing(),
  ] as const;
}

async function dishLogged(groupId: string, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: dishLogTable.id })
    .from(dishLogTable)
    .where(and(eq(dishLogTable.id, id), eq(dishLogTable.groupId, groupId)));
  return row !== undefined;
}

/** 追加の要求の id で、入った品目を引く(グループの今の liveEpoch 付き)。まとめた品目は1行にする。 */
async function addedItems(groupId: string, requestIds: Array<string>) {
  return db
    .selectDistinct(WRITTEN_COLUMNS)
    .from(itemAddTable)
    .innerJoin(itemTable, eq(itemTable.id, itemAddTable.itemId))
    .where(
      and(
        inArray(itemAddTable.id, requestIds),
        eq(itemAddTable.groupId, groupId),
        eq(itemTable.groupId, groupId),
      ),
    );
}
