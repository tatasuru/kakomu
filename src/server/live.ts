import { memberTable, organizationTable } from "@auth-schema";
import type { CloudContext } from "void";
import { and, db, eq } from "void/db";
import { defineLiveStream } from "void/live";
import { logger } from "void/log";
import { LIVE_CLIENT_HEADER, groupTopic, parseGroupTopic } from "../shared/live";
import type { LiveEvent } from "../shared/live";

/**
 * グループの変更を流す live stream(設計 §7.1)。接続と購読の変更は routes/live.ts。
 * 接続できるのはログインしている人だけ(Void の既定。持ち主は `user:<id>`)。
 * 購読できるのは、そのグループのメンバーで、liveEpoch が今の値のトピックだけ。
 */
export const live = defineLiveStream({
  id: "group",
  async onSubscribe({ topic, user }) {
    const userId = typeof user === "object" && user !== null && "id" in user ? user.id : null;
    if (typeof userId !== "string" || !(await canSubscribe(topic, userId))) {
      return new Response("Forbidden", { status: 403 });
    }
  },
});

/** その人が、そのトピックを今読んでよいか。メンバーで、トピックの liveEpoch が今の値のとき。 */
export async function canSubscribe(topic: string, userId: string): Promise<boolean> {
  const parsed = parseGroupTopic(topic);
  if (!parsed) {
    return false;
  }
  const o = organizationTable;
  const [row] = await db
    .select({ id: memberTable.id })
    .from(memberTable)
    .innerJoin(o, eq(o.id, memberTable.organizationId))
    .where(
      and(
        eq(memberTable.organizationId, parsed.groupId),
        eq(memberTable.userId, userId),
        eq(o.liveEpoch, parsed.liveEpoch),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** グループの今の liveEpoch。グループが無ければ null。 */
export async function groupLiveEpoch(groupId: string): Promise<number | null> {
  const o = organizationTable;
  const [row] = await db.select({ liveEpoch: o.liveEpoch }).from(o).where(eq(o.id, groupId));
  return row?.liveEpoch ?? null;
}

/**
 * グループのトピックに流す。保存の後に呼ぶ。配送は「最大1回」で、届かなくても画面は前面に戻ったときに読み直すので、
 * 失敗しても保存は失敗にしない(設計 §7.3)。
 */
export async function publishToGroup(
  groupId: string,
  liveEpoch: number,
  event: LiveEvent,
): Promise<void> {
  try {
    await live.publish(groupTopic(groupId, liveEpoch), event, { type: event.type });
  } catch (error) {
    logger.error("live: 通知を流せなかった", {
      message: error instanceof Error ? error.message.slice(0, 500) : String(error),
    });
  }
}

/** 品目の API に画面が付けた、画面ごとの id。無い・形が違うなら null。 */
export function liveClientId(c: CloudContext): string | null {
  const value = c.req.header(LIVE_CLIENT_HEADER);
  return value && /^[\w-]{1,64}$/.test(value) ? value : null;
}
