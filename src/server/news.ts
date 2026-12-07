import { memberTable } from "@auth-schema";
import { itemRequestTable, itemTable } from "@schema";
import { and, asc, db, desc, eq, exists, gte, isNotNull, isNull, ne, or } from "void/db";
import { toAvatar } from "../shared/avatars";
import { LEFT_MEMBER_NAME } from "../shared/log";
import type { NewsItem, NewsPerson, NewsRequest } from "../shared/news";
import { UNNAMED_MEMBER } from "../shared/requests";
import { jstDayStart } from "../shared/time";
import { canAcceptRequest } from "./requestList";

/**
 * おしらせ(docs/specs/news.md)。依頼の行と品目から出す。おしらせ専用の表は持たない。
 * 依頼は30日で消える(purge.ts)ので、出るのも30日分。
 */

const r = itemRequestTable;

/** 1回に出す件数。30日分をそのまま出すが、たくさん頼むグループでも画面が重くならないように止める。 */
export const NEWS_LIMIT = 100;

/** user.id から、おしらせに出す人を引く関数を返す。userId は見ている人。 */
export async function newsPeople(groupId: string, userId: string) {
  const members = await db
    .select({
      userId: memberTable.userId,
      displayName: memberTable.displayName,
      avatar: memberTable.avatar,
    })
    .from(memberTable)
    .where(eq(memberTable.organizationId, groupId));
  const people = new Map(
    members.map((member): [string, NewsPerson] => [
      member.userId,
      {
        name: member.displayName || UNNAMED_MEMBER,
        avatar: toAvatar(member.avatar),
        isMe: member.userId === userId,
      },
    ]),
  );
  return (id: string | null): NewsPerson =>
    (id && people.get(id)) || { name: LEFT_MEMBER_NAME, avatar: null, isMe: false };
}

/**
 * グループの依頼を新しい順に返す。requestId を渡すと、その1件だけ。
 * 品目が残っていない依頼(全部消した・別の依頼に付け替えた)は、見せる中身が無いので出さない。
 */
export async function newsRequests(
  groupId: string,
  userId: string,
  now: number,
  requestId?: string,
): Promise<Array<NewsRequest>> {
  const inGroup = and(eq(r.groupId, groupId), requestId ? eq(r.id, requestId) : undefined);
  const hasItems = exists(
    db
      .select({ id: itemTable.id })
      .from(itemTable)
      .where(and(eq(itemTable.requestId, r.id), isNull(itemTable.deletedAt))),
  );
  const [rows, itemRows, person] = await Promise.all([
    db
      .select()
      .from(r)
      .where(and(inGroup, hasItems))
      .orderBy(desc(r.createdAt), desc(r.id))
      .limit(NEWS_LIMIT),
    db
      .select({
        id: itemTable.id,
        requestId: itemTable.requestId,
        name: itemTable.name,
        quantity: itemTable.quantity,
        unit: itemTable.unit,
        status: itemTable.status,
        purchasedBy: itemTable.purchasedBy,
        purchasedAt: itemTable.purchasedAt,
      })
      .from(itemTable)
      .innerJoin(r, eq(r.id, itemTable.requestId))
      .where(and(inGroup, eq(itemTable.groupId, groupId), isNull(itemTable.deletedAt)))
      .orderBy(asc(itemTable.addedAt), asc(itemTable.id)),
    newsPeople(groupId, userId),
  ]);

  return rows.map((row) => {
    const ofRequest = itemRows.filter((item) => item.requestId === row.id);
    const boughtByOther = ofRequest.some(
      (item) => item.status === "purchased" && item.purchasedBy && item.purchasedBy !== userId,
    );
    const canAccept = canAcceptRequest(row, userId);
    const canThank =
      row.fromUserId === userId && row.doneAt !== null && row.thankedAt === null && boughtByOther;
    return {
      id: row.id,
      from: person(row.fromUserId),
      to: row.toUserId ? person(row.toUserId) : null,
      accepted: row.acceptedAt === null ? null : person(row.acceptedBy),
      message: row.message,
      items: ofRequest.map((item): NewsItem => {
        const bought = item.status === "purchased";
        return {
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          bought,
          buyer: bought ? person(item.purchasedBy) : null,
          purchasedAt: bought ? item.purchasedAt : null,
        };
      }),
      createdAt: row.createdAt,
      acceptedAt: row.acceptedAt,
      doneAt: row.doneAt,
      thankedAt: row.thankedAt,
      canAccept,
      canThank,
      forYou: canAccept || (canThank && (row.doneAt ?? 0) >= jstDayStart(now)),
    };
  });
}

/**
 * タブに出す数字。newsRequests の forYou と同じ条件を数える(news.test.ts で合うことを確かめる)。
 * グループの全ページの loader から呼ぶので、1文で済ませる。
 */
export function newsCount(groupId: string, userId: string, now: number): Promise<number> {
  const itemsWhere = (bought: boolean) =>
    exists(
      db
        .select({ id: itemTable.id })
        .from(itemTable)
        .where(
          and(
            eq(itemTable.requestId, r.id),
            isNull(itemTable.deletedAt),
            bought
              ? and(
                  eq(itemTable.status, "purchased"),
                  isNotNull(itemTable.purchasedBy),
                  ne(itemTable.purchasedBy, userId),
                )
              : undefined,
          ),
        ),
    );
  return db.$count(
    r,
    and(
      eq(r.groupId, groupId),
      or(
        and(
          isNull(r.doneAt),
          isNull(r.acceptedBy),
          or(isNull(r.fromUserId), ne(r.fromUserId, userId)),
          or(isNull(r.toUserId), eq(r.toUserId, userId)),
          itemsWhere(false),
        ),
        and(
          eq(r.fromUserId, userId),
          gte(r.doneAt, jstDayStart(now)),
          isNull(r.thankedAt),
          itemsWhere(true),
        ),
      ),
    ),
  );
}
