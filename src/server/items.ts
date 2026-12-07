import { organizationTable } from "@auth-schema";
import { itemMemoryTable, itemTable, storeTable } from "@schema";
import type { CloudContext } from "void";
import { and, asc, db, desc, eq, exists, gte, isNull, sql } from "void/db";
import type { Item, ItemMemory, PurchaseCount } from "../shared/items";
import type { UpdateItemRequest } from "../shared/schemas";
import { jstDayStart } from "../shared/time";
import { publishToGroup } from "./live";
import { settleRequest } from "./requestNotify";

/** API が返す品目の列。group_id は URL で決まるので返さない。 */
export const ITEM_COLUMNS = {
  id: itemTable.id,
  name: itemTable.name,
  nameKey: itemTable.nameKey,
  quantity: itemTable.quantity,
  unit: itemTable.unit,
  storeId: itemTable.storeId,
  status: itemTable.status,
  dishName: itemTable.dishName,
  assignedBy: itemTable.assignedBy,
  addedBy: itemTable.addedBy,
  addedAt: itemTable.addedAt,
  purchasedBy: itemTable.purchasedBy,
  purchasedAt: itemTable.purchasedAt,
  deletedAt: itemTable.deletedAt,
  updatedAt: itemTable.updatedAt,
  requestId: itemTable.requestId,
};

/** 品目の列と、グループの今の liveEpoch。書いた文で読むので、メンバーを外した後の変更は新しいトピックにだけ流れる(設計 §7.1)。 */
export const WRITTEN_COLUMNS = {
  ...ITEM_COLUMNS,
  liveEpoch: sql<number>`(select ${organizationTable.liveEpoch} from ${organizationTable} where ${organizationTable.id} = ${itemTable.groupId})`,
};

/**
 * 書いた品目をグループのほかの画面に流し(設計 §7.2)、liveEpoch を外して返す。
 * 品目を書く関数は、どれも保存の後にこれを呼ぶ。ハンドラから item 表を直接書かない。
 */
export async function publishItems(
  groupId: string,
  rows: Array<Item & { liveEpoch: number }>,
  clientId: string | null,
): Promise<Array<Item>> {
  const items = rows.map(({ liveEpoch: _, ...item }) => item);
  if (rows.length > 0) {
    await publishToGroup(groupId, rows[0].liveEpoch, { type: "items", items, clientId });
  }
  return items;
}

/** 書いた1行を流して、API の結果にする。行が無ければ not_found。 */
async function published(
  groupId: string,
  rows: Array<Item & { liveEpoch: number }>,
  clientId: string | null,
): Promise<ItemResult> {
  const [item] = await publishItems(groupId, rows, clientId);
  return item ? { ok: true, item } : { ok: false, reason: "not_found" };
}

/** そのグループの、その id の品目。どのクエリも id だけで引かない(設計 §6.6)。 */
const ofGroup = (groupId: string, itemId: string) =>
  and(eq(itemTable.groupId, groupId), eq(itemTable.id, itemId));

/**
 * リストの画面に出す品目と覚えた品目(設計 §5.3・§6.7)。品目は、買うもの全部(追加した順)と、
 * 今日(JST)買ったもの(新しい順)。消した行は出さない。
 */
export async function listItems(
  groupId: string,
  now: number,
): Promise<{ items: Array<Item>; memory: Array<ItemMemory> }> {
  const notDeleted = and(eq(itemTable.groupId, groupId), isNull(itemTable.deletedAt));
  const [toBuy, purchased, memory] = await Promise.all([
    db
      .select(ITEM_COLUMNS)
      .from(itemTable)
      .where(and(notDeleted, eq(itemTable.status, "to_buy")))
      .orderBy(asc(itemTable.addedAt), asc(itemTable.id)),
    db
      .select(ITEM_COLUMNS)
      .from(itemTable)
      .where(
        and(
          notDeleted,
          eq(itemTable.status, "purchased"),
          gte(itemTable.purchasedAt, jstDayStart(now)),
        ),
      )
      .orderBy(desc(itemTable.purchasedAt), asc(itemTable.id)),
    db
      .select({
        nameKey: itemMemoryTable.nameKey,
        displayName: itemMemoryTable.displayName,
        storeId: itemMemoryTable.storeId,
        quantity: itemMemoryTable.quantity,
        unit: itemMemoryTable.unit,
        source: itemMemoryTable.source,
        useCount: itemMemoryTable.useCount,
        lastUsedAt: itemMemoryTable.lastUsedAt,
      })
      .from(itemMemoryTable)
      .where(eq(itemMemoryTable.groupId, groupId)),
  ]);
  return { items: [...toBuy, ...purchased], memory };
}

/** 「よく買うもの」に数える期間と、返す品目の数(設計 §6.7)。 */
const PURCHASE_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;
const PURCHASE_COUNT_LIMIT = 100;

/**
 * 直近60日に買った品目を、nameKey ごとに数える(設計 §6.7 の「よく買うもの」)。回数の多い順・最近の順。
 * 追加では item_memory の行をつくらないので、覚えた品目だけでは、人が直した品目しか並ばない。
 * name は bare column で、SQLite は max() の行(いちばん最近買った行)の値を返す。
 */
export async function purchaseCounts(groupId: string, now: number): Promise<Array<PurchaseCount>> {
  const count = sql<number>`count(*)`;
  const lastPurchasedAt = sql<number>`max(${itemTable.purchasedAt})`;
  return db
    .select({ nameKey: itemTable.nameKey, name: itemTable.name, count, lastPurchasedAt })
    .from(itemTable)
    .where(
      and(
        eq(itemTable.groupId, groupId),
        gte(itemTable.purchasedAt, now - PURCHASE_WINDOW_MS),
        eq(itemTable.status, "purchased"),
        isNull(itemTable.deletedAt),
      ),
    )
    .groupBy(itemTable.nameKey)
    .orderBy(desc(count), desc(lastPurchasedAt))
    .limit(PURCHASE_COUNT_LIMIT);
}

export type ItemResult = { ok: true; item: Item } | { ok: false; reason: ItemError };

type ItemError = "not_found" | "unknown_store" | "id_conflict";

/** 品目の操作を断ったときの状態コードと文言。 */
export const ITEM_ERRORS = {
  not_found: { status: 404, message: "品目が見つかりません。画面を読み込み直してください。" },
  unknown_store: {
    status: 404,
    message: "お店が見つかりません。画面を読み込み直してください。",
  },
  id_conflict: { status: 409, message: "追加できませんでした。もう一度追加してください。" },
} as const satisfies Record<ItemError, { status: 404 | 409; message: string }>;

/**
 * API の応答。通ったら品目の行を、断ったら理由ごとの状態と文言を返す。
 * 通ったときは c.json ではなく値で返す。Void が値から応答の型を出し、画面の fetch が `item` を型付きで受け取れる。
 */
export function itemResponse(c: CloudContext, result: ItemResult) {
  if (result.ok) {
    return { item: result.item };
  }
  const { status, message } = ITEM_ERRORS[result.reason];
  return c.json({ message }, status);
}

export type UpdateItemInput = {
  groupId: string;
  userId: string;
  itemId: string;
  change: UpdateItemRequest;
  now: number;
  /** 操作した画面の id。その画面は自分の通知を無視する。 */
  clientId?: string | null;
};

/**
 * 品目の状態・売り場・数量のどれか1つを変える(設計 §6.6)。消した品目は変えない。
 * 売り場・数量を変えたら、覚えた品目のその値を人が決めたもの(source = user)で上書きする(F-5.5)。
 * 売り場は同じグループのものだけ。更新の SQL でも確かめ、確かめた後に消された売り場を指さない。
 */
export async function updateItem({
  groupId,
  userId,
  itemId,
  change,
  now,
  clientId = null,
}: UpdateItemInput): Promise<ItemResult> {
  const target = and(ofGroup(groupId, itemId), isNull(itemTable.deletedAt));

  if ("status" in change) {
    const purchased = change.status === "purchased";
    const rows = await db
      .update(itemTable)
      .set({
        status: change.status,
        purchasedBy: purchased ? userId : null,
        purchasedAt: purchased ? now : null,
        updatedAt: now,
      })
      .where(target)
      .returning(WRITTEN_COLUMNS);
    const result = await published(groupId, rows, clientId);
    await settleRequest(groupId, purchased ? rows[0]?.requestId : null, now);
    return result;
  }

  let where = target;
  let remembered: Partial<typeof itemMemoryTable.$inferInsert>;
  if ("storeId" in change) {
    const { storeId } = change;
    if (storeId !== null) {
      const inGroup = and(eq(storeTable.id, storeId), eq(storeTable.groupId, groupId));
      const [store] = await db.select({ id: storeTable.id }).from(storeTable).where(inGroup);
      if (!store) {
        return { ok: false, reason: "unknown_store" };
      }
      where = and(target, exists(db.select({ id: storeTable.id }).from(storeTable).where(inGroup)));
    }
    remembered = { storeId };
  } else {
    remembered = { quantity: change.quantity, unit: change.unit };
  }

  const [rows] = await db.batch([
    db
      .update(itemTable)
      .set({ ...remembered, ...("storeId" in change && { assignedBy: "user" }), updatedAt: now })
      .where(where)
      .returning(WRITTEN_COLUMNS),
    db
      .insert(itemMemoryTable)
      .select(
        db
          .select({
            groupId: itemTable.groupId,
            nameKey: itemTable.nameKey,
            displayName: itemTable.name,
            storeId: itemTable.storeId,
            quantity: itemTable.quantity,
            unit: itemTable.unit,
            source: sql<"user">`'user'`.as("source"),
            useCount: sql<number>`1`.as("use_count"),
            lastUsedAt: sql<number>`${now}`.as("last_used_at"),
          })
          .from(itemTable)
          .where(where),
      )
      .onConflictDoUpdate({
        target: [itemMemoryTable.groupId, itemMemoryTable.nameKey],
        set: { ...remembered, source: "user" },
      }),
  ]);
  return published(groupId, rows, clientId);
}

/** 消した品目を流し、頼まれていた品目なら依頼を片づける。品目を消す関数は、どれも保存の後にこれを呼ぶ。 */
export async function publishDeletedItems(
  groupId: string,
  rows: Array<Item & { liveEpoch: number }>,
  now: number,
  clientId: string | null,
): Promise<ItemResult> {
  const result = await published(groupId, rows, clientId);
  for (const requestId of new Set(rows.map((row) => row.requestId))) {
    await settleRequest(groupId, requestId, now);
  }
  return result;
}

/** 品目を消す(F-3.9)。行は残して deleted_at を入れ、restoreItem で戻せるようにする。2回目も同じ行を返す。 */
export async function deleteItem(
  groupId: string,
  itemId: string,
  now: number,
  clientId: string | null = null,
): Promise<ItemResult> {
  const rows = await db
    .update(itemTable)
    .set({ deletedAt: sql`coalesce(${itemTable.deletedAt}, ${now})`, updatedAt: now })
    .where(ofGroup(groupId, itemId))
    .returning(WRITTEN_COLUMNS);
  return publishDeletedItems(groupId, rows, now, clientId);
}

/** 消した品目を戻す(F-3.7 の取り消し)。 */
export async function restoreItem(
  groupId: string,
  itemId: string,
  now: number,
  clientId: string | null = null,
): Promise<ItemResult> {
  const rows = await db
    .update(itemTable)
    .set({ deletedAt: null, updatedAt: now })
    .where(ofGroup(groupId, itemId))
    .returning(WRITTEN_COLUMNS);
  return published(groupId, rows, clientId);
}
