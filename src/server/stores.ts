import { organizationTable } from "@auth-schema";
import { itemMemoryTable, itemTable, storeTable } from "@schema";
import { and, asc, db, eq, inArray, sql } from "void/db";
import type { SaveStoresRequest } from "../shared/schemas";
import { MAX_STORES, storeKindOfName } from "../shared/stores";
import type { StoreKind } from "../shared/stores";
import { groupLiveEpoch, publishToGroup } from "./live";

/** kind は辞書の振り分け(設計 §6.3)とリストの英字の見出しに使う。種類の無い売り場は null。 */
export type Store = { id: string; name: string; kind: StoreKind | null; visible: boolean };

/** グループの売り場を、リストに並べる順で返す。position が同じ行(同時の保存で起きうる)は、つくった順にする。 */
export async function listStores(groupId: string): Promise<Array<Store>> {
  return db
    .select({
      id: storeTable.id,
      name: storeTable.name,
      kind: storeTable.kind,
      visible: storeTable.visible,
    })
    .from(storeTable)
    .where(eq(storeTable.groupId, groupId))
    .orderBy(asc(storeTable.position), asc(storeTable.createdAt), asc(storeTable.id));
}

export type SaveStoresResult =
  | { ok: true; stores: Array<Store> }
  | { ok: false; reason: "unknown_store" | "store_limit" | "duplicate_name" | "no_visible_store" };

/**
 * 売り場の名前・並び・表示を、送られた順のとおりに書き、id の無い行を足し、deletedIds の行を消す(F-5.1・F-5.2)。
 * 書き込みは1つの batch にまとめ、全部が通るか、どれも残らないかにする。
 *
 * - 消すのは deletedIds に書かれた行だけ。送られなかった行(ほかの人が同時に足した行)は消さない。
 *   消してから足すので、8つの数には消した行が入らない。
 * - 8つまでは、足す行の insert の SQL の中で数える。数えてから書くと、同時に足されたときに9つ目ができる。
 *   上限を超えたら position を null にして NOT NULL で batch ごと失敗させる。
 * - 表示は1つ以上: batch の最後に、表示中の行が無ければ name を null にした行を入れ、NOT NULL で batch ごと失敗させる。
 *   送られた行がほかの人に同時に消されていると、送られた行の表示だけでは守れないため。
 * - 名前を入れ替える(A→B、B→A)と、1行ずつ書く途中で一意の索引に当たる。先に送られた行の名前を id にしてから付け直す。
 * - kind が送られたら、その種類にする。同じ種類の売り場がいくつあってもよい。
 * - kind を送らない古い画面の保存では、保存済みの行の kind を変えない。足す行は、名前が初期の売り場の名前と同じで、
 *   その種類の売り場がまだ無ければ kind を戻す(消してから足し直したとき)。
 */
export async function saveStores(
  groupId: string,
  { stores, deletedIds }: SaveStoresRequest,
  now: number,
): Promise<SaveStoresResult> {
  const known = new Set((await listStores(groupId)).map((store) => store.id));
  const sentIds = [
    ...stores.flatMap((store) => (store.id === undefined ? [] : [store.id])),
    ...deletedIds,
  ];
  if (sentIds.some((id) => !known.has(id))) {
    return { ok: false, reason: "unknown_store" };
  }

  const ofGroup = (id: string) => and(eq(storeTable.id, id), eq(storeTable.groupId, groupId));
  const existing = stores.flatMap((store, position) =>
    store.id === undefined ? [] : [{ ...store, id: store.id, position }],
  );
  const added = stores.flatMap((store, position) =>
    store.id === undefined ? [{ ...store, position }] : [],
  );
  // deletedIds が空なら、inArray は false になり、何も消さない。
  const deleted = db
    .delete(storeTable)
    .where(and(eq(storeTable.groupId, groupId), inArray(storeTable.id, deletedIds)));
  const statements = [
    ...existing.map((store) =>
      db.update(storeTable).set({ name: store.id }).where(ofGroup(store.id)),
    ),
    ...existing.map((store) => {
      const values: Partial<typeof storeTable.$inferInsert> = {
        name: store.name,
        visible: store.visible,
        position: store.position,
      };
      // kind を送らない古い画面の保存では、kind を変えない。
      if (store.kind !== undefined) {
        values.kind = store.kind;
      }
      return db.update(storeTable).set(values).where(ofGroup(store.id));
    }),
    ...added.map((store) => {
      const kind = store.kind === undefined ? storeKindOfName(store.name) : store.kind;
      return db.insert(storeTable).select(
        // 1行だけ返す organization から選び、値を組み立てる(drizzle の select は from が要る)。
        db
          .select({
            id: sql<string>`${crypto.randomUUID()}`.as("id"),
            groupId: organizationTable.id,
            name: sql<string>`${store.name}`.as("name"),
            kind: (kind === null
              ? sql<null>`null`
              : store.kind !== undefined
                ? sql<string>`${kind}`
                : sql<string>`case when not exists (select 1 from ${storeTable} where ${storeTable.groupId} = ${groupId} and ${storeTable.kind} = ${kind}) then ${kind} end`
            ).as("kind"),
            position:
              sql<number>`case when (select count(*) from ${storeTable} where ${storeTable.groupId} = ${groupId}) < ${MAX_STORES} then ${store.position} end`.as(
                "position",
              ),
            visible: sql<boolean>`${store.visible ? 1 : 0}`.as("visible"),
            createdAt: sql<number>`${now}`.as("created_at"),
          })
          .from(organizationTable)
          .where(eq(organizationTable.id, groupId)),
      );
    }),
  ];
  // 最後に置く。表示中の行が無ければ、name が null の行を入れようとして batch ごと失敗する。
  const keepVisible = db.insert(storeTable).select(
    db
      .select({
        id: sql<string>`${crypto.randomUUID()}`.as("id"),
        groupId: organizationTable.id,
        name: sql<string>`null`.as("name"),
        kind: sql<null>`null`.as("kind"),
        position: sql<number>`0`.as("position"),
        visible: sql<boolean>`0`.as("visible"),
        createdAt: sql<number>`${now}`.as("created_at"),
      })
      .from(organizationTable)
      .where(
        and(
          eq(organizationTable.id, groupId),
          sql`not exists (select 1 from ${storeTable} where ${storeTable.groupId} = ${groupId} and ${storeTable.visible} = 1)`,
        ),
      ),
  );

  try {
    // 消す売り場の品目と覚えた品目は「その他」に移す。delete より前に置く(D1 は外部キーを効かせる)。
    await db.batch([
      ...detachStores(groupId, deletedIds, now),
      deleted,
      ...statements,
      keepVisible,
    ]);
  } catch (error) {
    const reason = constraintReason(error);
    if (reason) {
      return { ok: false, reason };
    }
    throw error;
  }
  const [saved, liveEpoch] = await Promise.all([listStores(groupId), groupLiveEpoch(groupId)]);
  if (liveEpoch !== null) {
    // 売り場の変更は品目の売り場も変えるので、受けた画面はリストを読み直す(設計 §7.2)。
    await publishToGroup(groupId, liveEpoch, { type: "stores" });
  }
  return { ok: true, stores: saved };
}

/** batch が制約で断られた理由。ほかの人が同時に足した・名前を付けたときに起きる。 */
function constraintReason(error: unknown): Exclude<SaveStoresError, "unknown_store"> | null {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (e.message.includes("NOT NULL constraint failed: store.position")) {
      return "store_limit";
    }
    if (e.message.includes("UNIQUE constraint failed: store.group_id, store.name")) {
      return "duplicate_name";
    }
    if (e.message.includes("NOT NULL constraint failed: store.name")) {
      return "no_visible_store";
    }
  }
  return null;
}

type SaveStoresError = Extract<SaveStoresResult, { ok: false }>["reason"];

/** 保存を断ったときの状態コードと文言。どれも、ほかの人が同時に変えたときに起きる。 */
export const SAVE_STORES_ERRORS = {
  unknown_store: {
    status: 404,
    message: "見つからないお店があります。画面を読み込み直してください。",
  },
  store_limit: {
    status: 409,
    message: `お店は${MAX_STORES}つまでです。ほかの人がお店を足しました。画面を読み込み直してください。`,
  },
  duplicate_name: {
    status: 409,
    message: "同じ名前のお店があります。ほかの人が名前を付けました。画面を読み込み直してください。",
  },
  no_visible_store: {
    status: 409,
    message:
      "表示するお店がなくなります。ほかの人がお店を変えました。画面を読み込み直してください。",
  },
} as const satisfies Record<SaveStoresError, { status: 404 | 409; message: string }>;

/**
 * 売り場を消す batch に入れる2つの文。消す売り場の品目と覚えた品目を「その他」(store_id = null)にする。
 * 売り場の行を消す文より前に置く。外部キーの set null に頼らない(database-rules)。
 */
export function detachStores(groupId: string, storeIds: Array<string>, now: number) {
  return [
    db
      .update(itemTable)
      .set({ storeId: null, updatedAt: now })
      .where(and(eq(itemTable.groupId, groupId), inArray(itemTable.storeId, storeIds))),
    db
      .update(itemMemoryTable)
      .set({ storeId: null })
      .where(and(eq(itemMemoryTable.groupId, groupId), inArray(itemMemoryTable.storeId, storeIds))),
  ] as const;
}
