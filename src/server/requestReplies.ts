import { itemRequestTable, itemTable } from "@schema";
import { requireMember } from "./access";
import { defineHandler } from "void";
import { and, asc, db, eq, isNotNull, isNull, ne, or } from "void/db";
import {
  bestEffort,
  itemSummary,
  memberName,
  notifyMembers,
  publishRequests,
  requestItemNames,
  requestUrl,
} from "./requestNotify";
import { requestOfGroup, requestResponse } from "./requests";
import type { RequestResult } from "./requests";

// 依頼への返事(docs/specs/web-push.md)。引き受ける・ありがとう。

/**
 * 依頼を引き受ける。宛先が自分か「みんな」で、まだ誰も引き受けていない・全部買われていない依頼だけ。
 * 頼んだ本人は引き受けられない。2人が同時に押しても、条件付きの update で1人だけになる。
 */
export async function acceptRequest(
  groupId: string,
  userId: string,
  requestId: string,
  now: number,
): Promise<RequestResult> {
  const r = itemRequestTable;
  const [accepted] = await db
    .update(r)
    .set({ acceptedBy: userId, acceptedAt: now })
    .where(
      and(
        requestOfGroup(groupId, requestId),
        isNull(r.acceptedBy),
        isNull(r.doneAt),
        or(isNull(r.fromUserId), ne(r.fromUserId, userId)),
        or(isNull(r.toUserId), eq(r.toUserId, userId)),
      ),
    )
    .returning({ fromUserId: r.fromUserId, itemCount: r.itemCount });
  if (!accepted) {
    const [request] = await db
      .select({ acceptedBy: r.acceptedBy })
      .from(r)
      .where(requestOfGroup(groupId, requestId));
    if (!request) {
      return { ok: false, reason: "not_found" };
    }
    // 自分がもう引き受けている(押し直し・送り直し)なら、通知せずに成功にする。
    if (request.acceptedBy === userId) {
      return { ok: true, requestId };
    }
    if (request.acceptedBy) {
      return {
        ok: false,
        reason: "already_accepted",
        acceptedBy: await memberName(groupId, request.acceptedBy),
      };
    }
    return { ok: false, reason: "not_allowed" };
  }

  const { fromUserId, itemCount } = accepted;
  await bestEffort("引き受けの通知", async () => {
    await publishRequests(groupId);
    if (fromUserId) {
      const names = await requestItemNames(groupId, requestId);
      await notifyMembers(groupId, [fromUserId], {
        title: `${await memberName(groupId, userId)}さん`,
        body: `${itemSummary(names, Math.max(names.length, itemCount))}を引き受けました`,
        url: requestUrl(groupId, requestId),
      });
    }
  });
  return { ok: true, requestId };
}

/**
 * 全部買われた依頼に「ありがとう」を返す。頼んだ本人だけで、1回だけ。
 * 送る相手は、その依頼の品目を買った人(自分を除く)。
 */
export async function thankRequest(
  groupId: string,
  userId: string,
  requestId: string,
  now: number,
): Promise<RequestResult> {
  const r = itemRequestTable;
  const [thanked] = await db
    .update(r)
    .set({ thankedAt: now })
    .where(
      and(
        requestOfGroup(groupId, requestId),
        eq(r.fromUserId, userId),
        isNotNull(r.doneAt),
        isNull(r.thankedAt),
      ),
    )
    .returning({ id: r.id });
  if (!thanked) {
    const [request] = await db
      .select({ fromUserId: r.fromUserId, doneAt: r.doneAt })
      .from(r)
      .where(requestOfGroup(groupId, requestId));
    if (!request) {
      return { ok: false, reason: "not_found" };
    }
    if (request.fromUserId !== userId) {
      return { ok: false, reason: "not_allowed" };
    }
    return { ok: false, reason: request.doneAt === null ? "not_done" : "already_thanked" };
  }

  await bestEffort("ありがとうの通知", () => thankBuyers(groupId, userId, requestId));
  return { ok: true, requestId };
}

/** その依頼の品目を買った人(自分を除く)に「ありがとう」を送る。 */
async function thankBuyers(groupId: string, userId: string, requestId: string) {
  const buyers = await db
    .selectDistinct({ userId: itemTable.purchasedBy })
    .from(itemTable)
    .where(
      and(
        eq(itemTable.groupId, groupId),
        eq(itemTable.requestId, requestId),
        eq(itemTable.status, "purchased"),
        isNull(itemTable.deletedAt),
        isNotNull(itemTable.purchasedBy),
        ne(itemTable.purchasedBy, userId),
      ),
    )
    .orderBy(asc(itemTable.purchasedBy));
  await notifyMembers(
    groupId,
    buyers.flatMap((buyer) => (buyer.userId ? [buyer.userId] : [])),
    {
      title: `${await memberName(groupId, userId)}さん`,
      body: "ありがとう！",
      url: `/g/${groupId}`,
    },
  );
}

/** 依頼への返事の API。routes/api/g/[groupId]/requests/[requestId]/ の accept と thanks で使う。 */
export function replyHandler(reply: typeof acceptRequest) {
  return defineHandler(async (c) => {
    const groupId = c.req.param("groupId") ?? "";
    const { user } = await requireMember(c, groupId);
    const requestId = c.req.param("requestId") ?? "";
    return requestResponse(c, await reply(groupId, user.id, requestId, Date.now()));
  });
}
