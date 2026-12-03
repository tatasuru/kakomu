import { itemMemoryTable, itemTable, storeTable } from "@schema";
import { db, eq } from "void/db";
import type { AddItemRequest, UpdateItemRequest } from "../../shared/schemas";
import type { StoreKind } from "../../shared/stores";
import { addItem } from "../addItem";
import { updateItem } from "../items";
import type { ItemResult } from "../items";
import { insertGroup, resetGroupRows } from "./groupRows";

/**
 * テスト専用。品目のテストの共通の準備。`vi.mock("void/db")` で createSqliteDb に差し替えた db を使う。
 * グループは home(tatsu)と others(other)。home にスーパーとドラッグストア、others にスーパーを1つ置く。
 */
export const NOW = Date.parse("2026-12-03T03:00:00Z");
export const HOUR = 60 * 60 * 1000;

const USERS = { home: "tatsu", others: "other" } as const;
type GroupId = keyof typeof USERS;

async function insertStore(groupId: GroupId, kind: StoreKind, position: number): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(storeTable).values({
    id,
    groupId,
    name: `${kind}-${position}`,
    kind,
    position,
    visible: true,
    createdAt: NOW,
  });
  return id;
}

/** 表を空にしてグループと売り場を入れ、売り場の id を返す。beforeEach で呼ぶ。 */
export async function resetItemRows(): Promise<{
  supermarket: string;
  drugstore: string;
  othersStore: string;
}> {
  await resetGroupRows();
  await insertGroup("home", USERS.home);
  await insertGroup("others", USERS.others);
  return {
    supermarket: await insertStore("home", "supermarket", 0),
    drugstore: await insertStore("home", "drugstore", 1),
    othersStore: await insertStore("others", "supermarket", 0),
  };
}

/** 新しい要求の id で品目を追加する。 */
export function add(
  name: string,
  extra: Partial<AddItemRequest> = {},
  groupId: GroupId = "home",
  now = NOW,
): Promise<ItemResult> {
  return addItem({
    groupId,
    userId: USERS[groupId],
    request: { id: crypto.randomUUID(), name, ...extra },
    now,
  });
}

/** そのグループのメンバーとして品目を変える。 */
export function update(
  itemId: string,
  change: UpdateItemRequest,
  now = NOW,
  groupId: GroupId = "home",
): Promise<ItemResult> {
  return updateItem({ groupId, userId: USERS[groupId], itemId, change, now });
}

/** 通ったはずの操作の品目。断られていたらテストを落とす。 */
export function itemOf(result: ItemResult) {
  if (!result.ok) {
    throw new Error(`品目の操作が断られた: ${result.reason}`);
  }
  return result.item;
}

export const rowsOf = (groupId: GroupId) =>
  db.select().from(itemTable).where(eq(itemTable.groupId, groupId));

export const memoryOf = (groupId: GroupId) =>
  db.select().from(itemMemoryTable).where(eq(itemMemoryTable.groupId, groupId));
