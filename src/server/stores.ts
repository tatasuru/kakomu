import { organizationTable } from "@auth-schema";
import { storeTable } from "@schema";
import { and, asc, db, eq, sql } from "void/db";
import type { SaveStoresRequest } from "../shared/schemas";
import { MAX_STORES } from "../shared/stores";

export type Store = { id: string; name: string; visible: boolean };

/** グループの売り場を、リストに並べる順で返す。position が同じ行(同時の保存で起きうる)は、つくった順にする。 */
export async function listStores(groupId: string): Promise<Array<Store>> {
  return db
    .select({ id: storeTable.id, name: storeTable.name, visible: storeTable.visible })
    .from(storeTable)
    .where(eq(storeTable.groupId, groupId))
    .orderBy(asc(storeTable.position), asc(storeTable.createdAt), asc(storeTable.id));
}

export type SaveStoresResult =
  | { ok: true; stores: Array<Store> }
  | { ok: false; reason: "unknown_store" | "store_limit" | "duplicate_name" };

/**
 * 売り場の名前・並び・表示を、送られた順のとおりに書き、id の無い行を足す(F-5.1・F-5.2)。
 * 書き込みは1つの batch にまとめ、全部が通るか、どれも残らないかにする。
 *
 * - 8つまでは、足す行の insert の SQL の中で数える。数えてから書くと、同時に足されたときに9つ目ができる。
 *   上限を超えたら position を null にして NOT NULL で batch ごと失敗させる。
 * - 表示は1つ以上: 送られた行のどれかは表示(入口の Zod)で、送られた行は全部この値で上書きするので、同時に保存されても0にならない。
 * - 名前を入れ替える(A→B、B→A)と、1行ずつ書く途中で一意の索引に当たる。先に送られた行の名前を id にしてから付け直す。
 */
export async function saveStores(
  groupId: string,
  stores: SaveStoresRequest["stores"],
  now: number,
): Promise<SaveStoresResult> {
  const known = new Set((await listStores(groupId)).map((store) => store.id));
  if (stores.some((store) => store.id !== undefined && !known.has(store.id))) {
    return { ok: false, reason: "unknown_store" };
  }

  const ofGroup = (id: string) => and(eq(storeTable.id, id), eq(storeTable.groupId, groupId));
  const existing = stores.flatMap((store, position) =>
    store.id === undefined ? [] : [{ ...store, id: store.id, position }],
  );
  const added = stores.flatMap((store, position) =>
    store.id === undefined ? [{ ...store, position }] : [],
  );
  const statements = [
    ...existing.map((store) =>
      db.update(storeTable).set({ name: store.id }).where(ofGroup(store.id)),
    ),
    ...existing.map((store) =>
      db
        .update(storeTable)
        .set({ name: store.name, visible: store.visible, position: store.position })
        .where(ofGroup(store.id)),
    ),
    ...added.map((store) =>
      db.insert(storeTable).select(
        // 1行だけ返す organization から選び、値を組み立てる(drizzle の select は from が要る)。
        db
          .select({
            id: sql<string>`${crypto.randomUUID()}`.as("id"),
            groupId: organizationTable.id,
            name: sql<string>`${store.name}`.as("name"),
            kind: sql<null>`null`.as("kind"),
            position:
              sql<number>`case when (select count(*) from ${storeTable} where ${storeTable.groupId} = ${groupId}) < ${MAX_STORES} then ${store.position} end`.as(
                "position",
              ),
            visible: sql<boolean>`${store.visible ? 1 : 0}`.as("visible"),
            createdAt: sql<number>`${now}`.as("created_at"),
          })
          .from(organizationTable)
          .where(eq(organizationTable.id, groupId)),
      ),
    ),
  ];
  const [first, ...rest] = statements;
  if (first === undefined) {
    return { ok: true, stores: await listStores(groupId) };
  }

  try {
    await db.batch([first, ...rest]);
  } catch (error) {
    const reason = constraintReason(error);
    if (reason) {
      return { ok: false, reason };
    }
    throw error;
  }
  return { ok: true, stores: await listStores(groupId) };
}

/** batch が制約で断られた理由。ほかの人が同時に足した・名前を付けたときに起きる。 */
function constraintReason(error: unknown): "store_limit" | "duplicate_name" | null {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (e.message.includes("NOT NULL constraint failed: store.position")) {
      return "store_limit";
    }
    if (e.message.includes("UNIQUE constraint failed: store.group_id, store.name")) {
      return "duplicate_name";
    }
  }
  return null;
}

type SaveStoresError = Extract<SaveStoresResult, { ok: false }>["reason"];

/** 保存を断ったときの状態コードと文言。どれも、ほかの人が同時に変えたときに起きる。 */
export const SAVE_STORES_ERRORS = {
  unknown_store: {
    status: 404,
    message: "見つからない売り場があります。画面を読み込み直してください。",
  },
  store_limit: {
    status: 409,
    message: `売り場は${MAX_STORES}つまでです。ほかの人が売り場を足しました。画面を読み込み直してください。`,
  },
  duplicate_name: {
    status: 409,
    message:
      "同じ名前の売り場があります。ほかの人が名前を付けました。画面を読み込み直してください。",
  },
} as const satisfies Record<SaveStoresError, { status: 404 | 409; message: string }>;
