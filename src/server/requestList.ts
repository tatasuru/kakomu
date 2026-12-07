import { memberTable } from "@auth-schema";
import { itemRequestTable, itemTable, pushSubscriptionTable } from "@schema";
import { and, db, desc, eq, inArray, isNotNull, isNull, ne, or } from "void/db";
import { UNNAMED_MEMBER } from "../shared/requests";
import type { ListRequest, RequestMember } from "../shared/requests";

/**
 * リストの画面に出す依頼と、頼める相手(docs/specs/web-push.md の「画面」)。
 * 依頼は、まだ全部買われていないもの。通知から開いた依頼(focusId)は、全部買われていても返す(帯で「ありがとう」を出すため)。
 */
export async function listRequests(
  groupId: string,
  userId: string,
  focusId: string | null,
): Promise<{ requests: Array<ListRequest>; members: Array<RequestMember> }> {
  const open = isNull(itemRequestTable.doneAt);
  const [rows, memberRows] = await Promise.all([
    db
      .select()
      .from(itemRequestTable)
      .where(
        and(
          eq(itemRequestTable.groupId, groupId),
          focusId ? or(open, eq(itemRequestTable.id, focusId)) : open,
        ),
      )
      .orderBy(desc(itemRequestTable.createdAt)),
    db
      .select({ userId: memberTable.userId, displayName: memberTable.displayName })
      .from(memberTable)
      .where(eq(memberTable.organizationId, groupId)),
  ]);
  const others = memberRows.filter((member) => member.userId !== userId);
  const notifying = await usersWithPush(others.map((member) => member.userId));
  const nameOf = new Map(memberRows.map((member) => [member.userId, member.displayName]));
  const name = (id: string | null) => (id && nameOf.get(id)) || UNNAMED_MEMBER;

  const requests = await Promise.all(
    rows.map(async (row): Promise<ListRequest> => {
      const mine = row.fromUserId === userId;
      const done = row.doneAt !== null;
      const doneBy =
        done && row.fromUserId ? await lastBuyer(groupId, row.id, row.fromUserId) : null;
      return {
        id: row.id,
        fromName: name(row.fromUserId),
        toName: row.toUserId ? name(row.toUserId) : null,
        acceptedName: row.acceptedBy ? name(row.acceptedBy) : null,
        message: row.message,
        itemCount: row.itemCount,
        mine,
        canAccept: canAcceptRequest(row, userId),
        done,
        doneName: doneBy ? name(doneBy) : null,
        canThank: mine && done && doneBy !== null && row.thankedAt === null,
      };
    }),
  );
  return {
    requests,
    members: others.map((member) => ({
      userId: member.userId,
      name: name(member.userId),
      notify: notifying.has(member.userId),
    })),
  };
}

/** 引き受けられるか。宛先が自分か「みんな」で、自分が頼んだのではなく、まだ誰も引き受けていない・全部買われていない。 */
export const canAcceptRequest = (row: typeof itemRequestTable.$inferSelect, userId: string) =>
  row.fromUserId !== userId &&
  row.doneAt === null &&
  !row.acceptedBy &&
  (row.toUserId === null || row.toUserId === userId);

/** 通知をオンにした端末が1台でもある人。 */
async function usersWithPush(userIds: Array<string>): Promise<Set<string>> {
  if (userIds.length === 0) {
    return new Set();
  }
  const rows = await db
    .selectDistinct({ userId: pushSubscriptionTable.userId })
    .from(pushSubscriptionTable)
    .where(inArray(pushSubscriptionTable.userId, userIds));
  return new Set(rows.map((row) => row.userId));
}

/** その依頼の品目のうち、userId 以外の人が買ったもの(消したものを除く)。 */
export const boughtByOthers = (groupId: string, requestId: string, userId: string) =>
  and(
    eq(itemTable.groupId, groupId),
    eq(itemTable.requestId, requestId),
    eq(itemTable.status, "purchased"),
    isNull(itemTable.deletedAt),
    isNotNull(itemTable.purchasedBy),
    ne(itemTable.purchasedBy, userId),
  );

/** その依頼の品目を最後に買った人(頼んだ人を除く)。いなければ null。 */
export async function lastBuyer(groupId: string, requestId: string, fromUserId: string) {
  const [row] = await db
    .select({ buyer: itemTable.purchasedBy })
    .from(itemTable)
    .where(boughtByOthers(groupId, requestId, fromUserId))
    .orderBy(desc(itemTable.purchasedAt))
    .limit(1);
  return row?.buyer ?? null;
}
