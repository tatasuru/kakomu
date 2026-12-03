import {
  emailQuotaTable,
  itemAddTable,
  itemTable,
  joinAttemptTable,
  loginCodeSendTable,
} from "@schema";
import { and, db, inArray, isNotNull, lt } from "void/db";
import { jstDay } from "../shared/time";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 消した品目と追加の記録を残す日数。消した品目は、この間だけ取り消しやトーストの「取り消す」で戻せる。 */
export const ITEM_RETENTION_MS = 30 * DAY_MS;
/** 送りすぎを数える記録を残す時間。数える幅はどれも1日より短い(loginCode.ts・invites.ts)。 */
export const ATTEMPT_RETENTION_MS = DAY_MS;

/**
 * 古い行を消す(計画 P4-3)。毎日 crons/purge.ts から呼ぶ。何度呼んでも同じ結果になる。
 * 消した品目は、先にその品目を指す item_add の行を消してから消す(外部キーの順)。
 * 購入済みの品目は履歴に使うので消さない。料理のキャッシュ(dish_cache)は P3-2 で足す。
 */
export async function purgeOld(now: number) {
  const itemCutoff = now - ITEM_RETENTION_MS;
  const attemptCutoff = now - ATTEMPT_RETENTION_MS;
  const deletedItems = db
    .select({ id: itemTable.id })
    .from(itemTable)
    .where(and(isNotNull(itemTable.deletedAt), lt(itemTable.deletedAt, itemCutoff)));
  await db.batch([
    db.delete(itemAddTable).where(inArray(itemAddTable.itemId, deletedItems)),
    db
      .delete(itemTable)
      .where(and(isNotNull(itemTable.deletedAt), lt(itemTable.deletedAt, itemCutoff))),
    db.delete(itemAddTable).where(lt(itemAddTable.createdAt, itemCutoff)),
    db.delete(joinAttemptTable).where(lt(joinAttemptTable.at, attemptCutoff)),
    db.delete(loginCodeSendTable).where(lt(loginCodeSendTable.createdAt, attemptCutoff)),
    db.delete(emailQuotaTable).where(lt(emailQuotaTable.day, jstDay(now))),
  ]);
}
