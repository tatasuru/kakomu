import {
  dinnerAskTable,
  dinnerNoticeTable,
  dinnerVoteTable,
  dishCacheTable,
  emailQuotaTable,
  itemAddTable,
  itemRequestTable,
  itemTable,
  joinAttemptTable,
  loginCodeSendTable,
} from "@schema";
import { and, db, inArray, isNotNull, lt, lte } from "void/db";
import { jstDay } from "../shared/time";
import { DISH_CACHE_MS } from "./ai/dish";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 消した品目と追加の記録を残す日数。消した品目は、この間だけ取り消しやトーストの「取り消す」で戻せる。 */
export const ITEM_RETENTION_MS = 30 * DAY_MS;
/** 送りすぎを数える記録を残す時間。数える幅はどれも1日より短い(loginCode.ts・invites.ts)。 */
export const ATTEMPT_RETENTION_MS = DAY_MS;

/**
 * 古い行を消す(計画 P4-3)。毎日 crons/purge.ts から呼ぶ。何度呼んでも同じ結果になる。
 * 消した品目は、先にその品目を指す item_add の行を消してから消す(外部キーの順)。
 * 購入済みの品目は履歴に使うので消さない。料理の結果(dish_cache)は、使わなくなった(30日を過ぎた)行を消す。
 */
export async function purgeOld(now: number) {
  const itemCutoff = now - ITEM_RETENTION_MS;
  const attemptCutoff = now - ATTEMPT_RETENTION_MS;
  const deletedItems = db
    .select({ id: itemTable.id })
    .from(itemTable)
    .where(and(isNotNull(itemTable.deletedAt), lt(itemTable.deletedAt, itemCutoff)));
  const oldRequests = db
    .select({ id: itemRequestTable.id })
    .from(itemRequestTable)
    .where(lt(itemRequestTable.createdAt, itemCutoff));
  await db.batch([
    db.delete(itemAddTable).where(inArray(itemAddTable.itemId, deletedItems)),
    db
      .delete(itemTable)
      .where(and(isNotNull(itemTable.deletedAt), lt(itemTable.deletedAt, itemCutoff))),
    db.delete(itemAddTable).where(lt(itemAddTable.createdAt, itemCutoff)),
    // 依頼は30日で消す。品目が依頼を指すので、先に外してから消す(外部キーの順)。購入済みの品目は残る。
    db.update(itemTable).set({ requestId: null }).where(inArray(itemTable.requestId, oldRequests)),
    db.delete(itemRequestTable).where(lt(itemRequestTable.createdAt, itemCutoff)),
    // 夕飯の質問・返事・通知の記録も30日で消す。決まった夕飯(dinner)は、候補に使うので残す。
    db.delete(dinnerAskTable).where(lt(dinnerAskTable.day, jstDay(itemCutoff))),
    db.delete(dinnerVoteTable).where(lt(dinnerVoteTable.day, jstDay(itemCutoff))),
    db.delete(dinnerNoticeTable).where(lt(dinnerNoticeTable.day, jstDay(itemCutoff))),
    db.delete(joinAttemptTable).where(lt(joinAttemptTable.at, attemptCutoff)),
    db.delete(loginCodeSendTable).where(lt(loginCodeSendTable.createdAt, attemptCutoff)),
    db.delete(emailQuotaTable).where(lt(emailQuotaTable.day, jstDay(now))),
    // 結果を使うのは created_at > now - DISH_CACHE_MS の行(ai/dish.ts)。使わない行と同じ境目で消す。
    db.delete(dishCacheTable).where(lte(dishCacheTable.createdAt, now - DISH_CACHE_MS)),
  ]);
}
