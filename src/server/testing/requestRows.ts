import { memberTable } from "@auth-schema";
import { itemRequestTable } from "@schema";
import { and, db, eq } from "void/db";
import { updateItem } from "../items";
import { createRequest } from "../requests";
import type { RequestResult } from "../requests";
import { insertMember, insertUser } from "./groupRows";
import { NOW, add, itemOf, resetItemRows } from "./itemRows";

/**
 * テスト専用。依頼のテストの共通の準備。home は たつ(tatsu・頼む人)・ゆう(yu)・名前の無い mi の3人。
 * `vi.mock("void/db")` で createSqliteDb に差し替えた db を使う。
 */
export async function resetRequestRows(): Promise<void> {
  await resetItemRows();
  for (const id of ["yu", "mi"]) {
    await insertUser(id);
    await insertMember("home", id, "member");
  }
  for (const [userId, displayName] of [
    ["tatsu", "たつ"],
    ["yu", "ゆう"],
  ]) {
    await db
      .update(memberTable)
      .set({ displayName })
      .where(and(eq(memberTable.organizationId, "home"), eq(memberTable.userId, userId)));
  }
}

/** home の品目を足して id を返す。足した順に並ぶよう、時刻を1ずつずらす。 */
let added = 0;
export const item = async (name: string) =>
  itemOf(await add(name, {}, "home", NOW - 1000 + added++)).id;

/** たつが home で頼む。 */
export const send = (
  itemIds: Array<string>,
  to: string | null = null,
  message?: string,
  now = NOW,
) => createRequest({ groupId: "home", userId: "tatsu", request: { itemIds, to, message }, now });

export const buy = (
  userId: string,
  itemId: string,
  now = NOW,
  status: "purchased" | "to_buy" = "purchased",
) => updateItem({ groupId: "home", userId, itemId, change: { status }, now });

export function idOf(result: RequestResult): string {
  if (!result.ok) {
    throw new Error(`依頼が断られた: ${result.reason}`);
  }
  return result.requestId;
}

export const requestRow = async (id: string) =>
  (await db.select().from(itemRequestTable).where(eq(itemRequestTable.id, id)))[0];
