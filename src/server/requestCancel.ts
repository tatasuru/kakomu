import { memberTable } from "@auth-schema";
import { itemRequestTable, itemTable } from "@schema";
import { and, db, eq, exists, isNull, ne, sql } from "void/db";
import { WRITTEN_COLUMNS, publishItems } from "./items";
import {
  bestEffort,
  itemSummary,
  memberName,
  notifyMembers,
  publishRequests,
} from "./requestNotify";
import { requestOfGroup } from "./requests";
import type { RequestResult } from "./requests";

export type CancelRequestInput = {
  groupId: string;
  userId: string;
  requestId: string;
  /** まだ買っていない品目を、リストからも消すか。false なら、頼む前の品目としてリストに残す。 */
  removeItems: boolean;
  now: number;
  clientId?: string | null;
};

/**
 * 依頼を取り消す(docs/specs/news.md)。頼んだ本人だけで、全部買われる前まで。
 * 依頼の行は消し、品目からは依頼の印を外す。買い終えた品目は購入済みのまま残す。
 * 同時に全部買われたときに片方だけ書かれないよう、同じ条件を付けた文を1つの batch で流す。
 * 相手が買いに行かないよう、引き受けた人に、いなければ頼んだ相手に知らせる。
 */
export async function cancelRequest({
  groupId,
  userId,
  requestId,
  removeItems,
  now,
  clientId = null,
}: CancelRequestInput): Promise<RequestResult> {
  const r = itemRequestTable;
  const cancellable = and(
    requestOfGroup(groupId, requestId),
    eq(r.fromUserId, userId),
    isNull(r.doneAt),
  );
  const [rows, [cancelled]] = await db.batch([
    db
      .update(itemTable)
      .set({
        requestId: null,
        updatedAt: now,
        ...(removeItems && {
          deletedAt: sql`case when ${itemTable.status} = 'to_buy' then coalesce(${itemTable.deletedAt}, ${now}) else ${itemTable.deletedAt} end`,
        }),
      })
      .where(
        and(
          eq(itemTable.groupId, groupId),
          eq(itemTable.requestId, requestId),
          exists(db.select({ id: r.id }).from(r).where(cancellable)),
        ),
      )
      .returning(WRITTEN_COLUMNS),
    db.delete(r).where(cancellable).returning({ toUserId: r.toUserId, acceptedBy: r.acceptedBy }),
  ]);
  if (!cancelled) {
    const [request] = await db
      .select({ fromUserId: r.fromUserId })
      .from(r)
      .where(requestOfGroup(groupId, requestId));
    if (!request) {
      return { ok: false, reason: "not_found" };
    }
    return { ok: false, reason: request.fromUserId === userId ? "already_done" : "not_allowed" };
  }

  const items = await publishItems(groupId, rows, clientId);
  await bestEffort("取り消しの通知", async () => {
    await publishRequests(groupId);
    // 前から消えていた品目と、もう買った品目は、知らせる名前に入れない。
    const names = items
      .filter(
        (item) => item.status === "to_buy" && (item.deletedAt === null || item.deletedAt === now),
      )
      .sort((a, b) => a.addedAt - b.addedAt)
      .map((item) => item.name);
    const only = cancelled.acceptedBy ?? cancelled.toUserId;
    await notifyMembers(groupId, only ? [only] : await othersOf(groupId, userId), {
      title: `${await memberName(groupId, userId)}さん`,
      body: `${itemSummary(names)}の依頼を取り消しました`,
      url: `/g/${groupId}`,
    });
  });
  return { ok: true, requestId };
}

/** グループの、自分以外のメンバー。 */
async function othersOf(groupId: string, userId: string): Promise<Array<string>> {
  const rows = await db
    .select({ userId: memberTable.userId })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), ne(memberTable.userId, userId)));
  return rows.map((row) => row.userId);
}
