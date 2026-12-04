import { memberTable } from "@auth-schema";
import { itemRequestTable, itemTable } from "@schema";
import { and, asc, db, desc, eq, inArray, isNotNull, isNull, ne } from "void/db";
import { logger } from "void/log";
import { groupLiveEpoch, publishToGroup } from "./live";
import { sendToUser } from "./push";
import type { PushPayload } from "./push";

/**
 * 依頼(docs/specs/web-push.md)の通知と、「全部買いました」の判定。
 * items.ts から呼ぶので、items.ts を import しない(循環を避ける)。
 */

/**
 * 保存の後の通知。失敗しても、保存した操作は成功のままにする(画面は押した瞬間に変わっていて、500 だと巻き戻るため)。
 */
export async function bestEffort(label: string, task: () => Promise<void>): Promise<void> {
  try {
    await task();
  } catch (error) {
    logger.error(`request: ${label}を送れなかった`, {
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

/** 名前が無いメンバーの呼び方。 */
const UNNAMED = "メンバー";

/** そのグループでの表示名。メンバーでない・名前が無ければ「メンバー」。 */
export async function memberName(groupId: string, userId: string): Promise<string> {
  const [row] = await db
    .select({ displayName: memberTable.displayName })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), eq(memberTable.userId, userId)));
  return row?.displayName ?? UNNAMED;
}

/** 品目の名前を2つまで並べ、残りは「ほか◯品」にする。 */
export function itemSummary(names: ReadonlyArray<string>, total = names.length): string {
  const shown = names.slice(0, 2).join("・");
  const rest = total - Math.min(names.length, 2);
  return rest > 0 ? `${shown}ほか${rest}品` : shown;
}

/** 通知をタップして開く先。リストの画面が依頼の帯を出す。 */
export const requestUrl = (groupId: string, requestId: string) =>
  `/g/${groupId}?request=${encodeURIComponent(requestId)}`;

/** その依頼の品目の名前(消していないもの)。リストと同じ、追加した順。 */
export async function requestItemNames(groupId: string, requestId: string): Promise<Array<string>> {
  const rows = await db
    .select({ name: itemTable.name })
    .from(itemTable)
    .where(
      and(
        eq(itemTable.groupId, groupId),
        eq(itemTable.requestId, requestId),
        isNull(itemTable.deletedAt),
      ),
    )
    .orderBy(asc(itemTable.addedAt), asc(itemTable.id));
  return rows.map((row) => row.name);
}

/**
 * 今もそのグループのメンバーの人にだけ送る。抜けた人には送らない。
 * 1回のリクエストの中で全員の全端末に送る。CPU の時間が足りなくなったら Queues に分ける(docs/specs/web-push.md)。
 */
export async function notifyMembers(
  groupId: string,
  userIds: ReadonlyArray<string>,
  payload: PushPayload,
): Promise<void> {
  if (userIds.length === 0) {
    return;
  }
  const members = await db
    .select({ userId: memberTable.userId })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), inArray(memberTable.userId, [...userIds])));
  await Promise.all(members.map((member) => sendToUser(member.userId, payload)));
}

/** 依頼が変わったことを、グループのほかの画面に流す。画面は読み直す。 */
export async function publishRequests(groupId: string): Promise<void> {
  const liveEpoch = await groupLiveEpoch(groupId);
  if (liveEpoch !== null) {
    await publishToGroup(groupId, liveEpoch, { type: "requests" });
  }
}

/**
 * 依頼の品目に、買うもので消していないものが残っていなければ、依頼を「全部買われた」にする。
 * 品目を購入済みにした・消した後に、その品目の request_id で呼ぶ(頼まれていなければ何もしない)。done_at は条件付きの update で1回だけ入るので、
 * 購入済みを取り消してもう一度買っても、「全部買いました」は二度送らない。
 * 頼んだ人のほかに買った人がいなければ(全部消した・自分で買った)、送らない。
 */
export async function settleRequest(
  groupId: string,
  requestId: string | null | undefined,
  now: number,
) {
  if (requestId) {
    await bestEffort("全部買いました", () => settle(groupId, requestId, now));
  }
}

async function settle(groupId: string, requestId: string, now: number) {
  const ofRequest = and(eq(itemTable.groupId, groupId), eq(itemTable.requestId, requestId));
  const remaining = await db.$count(
    itemTable,
    and(ofRequest, eq(itemTable.status, "to_buy"), isNull(itemTable.deletedAt)),
  );
  if (remaining > 0) {
    return;
  }
  const [request] = await db
    .update(itemRequestTable)
    .set({ doneAt: now })
    .where(
      and(
        eq(itemRequestTable.id, requestId),
        eq(itemRequestTable.groupId, groupId),
        isNull(itemRequestTable.doneAt),
      ),
    )
    .returning({ fromUserId: itemRequestTable.fromUserId });
  if (!request) {
    return;
  }
  await publishRequests(groupId);
  const { fromUserId } = request;
  if (!fromUserId) {
    return;
  }
  const bought = and(
    ofRequest,
    eq(itemTable.status, "purchased"),
    isNull(itemTable.deletedAt),
    isNotNull(itemTable.purchasedBy),
  );
  const [last] = await db
    .select({ buyer: itemTable.purchasedBy })
    .from(itemTable)
    .where(and(bought, ne(itemTable.purchasedBy, fromUserId)))
    .orderBy(desc(itemTable.purchasedAt))
    .limit(1);
  if (!last?.buyer) {
    return;
  }
  const total = await db.$count(itemTable, bought);
  await notifyMembers(groupId, [fromUserId], {
    title: `${await memberName(groupId, last.buyer)}さん`,
    body: `頼んだ${total}品を全部買いました`,
    url: requestUrl(groupId, requestId),
  });
}
