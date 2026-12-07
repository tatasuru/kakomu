import { memberTable, organizationTable } from "@auth-schema";
import { itemRequestTable, itemTable } from "@schema";
import type { CloudContext } from "void";
import {
  and,
  count,
  db,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  ne,
  notExists,
  sql,
} from "void/db";
import type { CreateRequest } from "../shared/schemas";
import { WRITTEN_COLUMNS, publishItems } from "./items";
import {
  bestEffort,
  itemSummary,
  memberName,
  notifyMembers,
  publishRequests,
  requestUrl,
  settleRequest,
} from "./requestNotify";

/**
 * 「これ買ってきて」の依頼(docs/specs/web-push.md)。頼む・引き受ける・ありがとう。
 * 「全部買いました」は品目を購入済みにしたときに requestNotify.ts の settleRequest が送る。
 */

/** 同じ人から同じグループへ頼めるのは、この間に1回まで。 */
export const REQUEST_INTERVAL_MS = 60 * 1000;

type RequestError =
  | "bad_items"
  | "bad_recipient"
  | "too_soon"
  | "not_found"
  | "not_allowed"
  | "already_accepted"
  | "not_done"
  | "already_done"
  | "already_thanked";

export type RequestResult =
  | { ok: true; requestId: string }
  | { ok: false; reason: RequestError; acceptedBy?: string };

/** 依頼の操作を断ったときの状態コードと文言。 */
export const REQUEST_ERRORS = {
  bad_items: {
    status: 400,
    message: "頼めない品目が入っています。画面を読み込み直してください。",
  },
  bad_recipient: { status: 400, message: "相手が見つかりません。画面を読み込み直してください。" },
  too_soon: { status: 429, message: "少し待ってから送ってください。" },
  not_found: { status: 404, message: "依頼が見つかりません。画面を読み込み直してください。" },
  not_allowed: { status: 403, message: "この依頼には返せません。" },
  already_accepted: { status: 409, message: "ほかのメンバーが引き受けています。" },
  not_done: { status: 409, message: "まだ全部は買われていません。" },
  already_done: { status: 409, message: "もう全部買われています。" },
  already_thanked: { status: 409, message: "ありがとうは送ってあります。" },
} as const satisfies Record<RequestError, { status: 400 | 403 | 404 | 409 | 429; message: string }>;

/** API の応答。通ったら依頼の id を、断ったら理由ごとの状態と文言を返す。 */
export function requestResponse(c: CloudContext, result: RequestResult) {
  if (result.ok) {
    return { requestId: result.requestId };
  }
  const { status, message } = REQUEST_ERRORS[result.reason];
  return c.json(
    { message: result.acceptedBy ? `${result.acceptedBy}さんが引き受けています。` : message },
    status,
  );
}

export const requestOfGroup = (groupId: string, requestId: string) =>
  and(eq(itemRequestTable.id, requestId), eq(itemRequestTable.groupId, groupId));

export type CreateRequestInput = {
  groupId: string;
  userId: string;
  request: CreateRequest;
  now: number;
  clientId?: string | null;
};

/**
 * 品目を頼む。品目は同じグループの、買うもので消していないものだけ。1つでも外れたら全体を断る。
 * 相手は同じグループの自分以外のメンバー(null は「みんな」)。
 * 送りすぎは、1分以内の自分の依頼が無いときだけ入れる1文の insert で防ぐ(database-rules の「読んでから書く」)。
 */
export async function createRequest({
  groupId,
  userId,
  request,
  now,
  clientId = null,
}: CreateRequestInput): Promise<RequestResult> {
  const { itemIds, to, message } = request;
  const target = and(
    eq(itemTable.groupId, groupId),
    inArray(itemTable.id, itemIds),
    eq(itemTable.status, "to_buy"),
    isNull(itemTable.deletedAt),
  );
  const allTargeted = async () => (await db.$count(itemTable, target)) === itemIds.length;
  if (!(await allTargeted())) {
    return { ok: false, reason: "bad_items" };
  }
  const others = await db
    .select({ userId: memberTable.userId })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), ne(memberTable.userId, userId)));
  if (to !== null && !others.some((member) => member.userId === to)) {
    return { ok: false, reason: "bad_recipient" };
  }

  // すでに別の依頼に付いている品目は、新しい依頼に付け替える。前の依頼は、品目が残っていなければ閉じる。
  const previous = await db
    .selectDistinct({ requestId: itemTable.requestId })
    .from(itemTable)
    .where(and(target, isNotNull(itemTable.requestId)));

  const id = crypto.randomUUID();
  const recent = db
    .select({ id: itemRequestTable.id })
    .from(itemRequestTable)
    .where(
      and(
        eq(itemRequestTable.groupId, groupId),
        eq(itemRequestTable.fromUserId, userId),
        gt(itemRequestTable.createdAt, now - REQUEST_INTERVAL_MS),
      ),
    );
  const [inserted, rows] = await db.batch([
    db
      .insert(itemRequestTable)
      .select(
        db
          .select({
            id: sql<string>`${id}`.as("id"),
            groupId: organizationTable.id,
            fromUserId: sql<string>`${userId}`.as("from_user_id"),
            toUserId: sql<string | null>`${to}`.as("to_user_id"),
            message: sql<string | null>`${message ?? null}`.as("message"),
            itemCount: sql<number>`${itemIds.length}`.as("item_count"),
            acceptedBy: sql<null>`null`.as("accepted_by"),
            acceptedAt: sql<null>`null`.as("accepted_at"),
            doneAt: sql<null>`null`.as("done_at"),
            thankedAt: sql<null>`null`.as("thanked_at"),
            createdAt: sql<number>`${now}`.as("created_at"),
          })
          .from(organizationTable)
          .where(
            and(
              eq(organizationTable.id, groupId),
              notExists(recent),
              // 確かめてから書くまでの間に買われた・消された品目があれば、依頼をつくらない。
              sql`(${db.select({ n: count() }).from(itemTable).where(target)}) = ${itemIds.length}`,
            ),
          ),
      )
      .returning({ id: itemRequestTable.id }),
    db
      .update(itemTable)
      .set({ requestId: id, updatedAt: now })
      .where(
        and(
          target,
          exists(
            db
              .select({ id: itemRequestTable.id })
              .from(itemRequestTable)
              .where(eq(itemRequestTable.id, id)),
          ),
        ),
      )
      .returning(WRITTEN_COLUMNS),
  ]);
  if (inserted.length === 0) {
    return { ok: false, reason: (await allTargeted()) ? "too_soon" : "bad_items" };
  }

  const items = await publishItems(groupId, rows, clientId);
  await bestEffort("依頼の通知", async () => {
    for (const { requestId } of previous) {
      await settleRequest(groupId, requestId, now);
    }
    await publishRequests(groupId);
    // 名前は、頼んだときに選んだ順(画面の並び)で出す。
    const nameOf = new Map(items.map((row) => [row.id, row.name]));
    const names = itemIds.flatMap((itemId) => nameOf.get(itemId) ?? []);
    const name = await memberName(groupId, userId);
    await notifyMembers(groupId, to === null ? others.map((member) => member.userId) : [to], {
      title: `${name}さんから`,
      body: `${itemSummary(names)}お願い！${message ? `\n${message}` : ""}`,
      url: requestUrl(groupId, id),
    });
  });
  return { ok: true, requestId: id };
}
