import { memberTable } from "@auth-schema";
import { itemTable } from "@schema";
import { and, asc, db, desc, eq, inArray, isNull, lt, sql } from "void/db";
import type { LogDay, LogItem, PurchaseLog } from "../shared/log";
import { LOG_DAYS_PER_PAGE, RECENTLY_BOUGHT_LIMIT } from "../shared/log";
import { DAY_MS, JST_OFFSET_MS, jstDayStart } from "../shared/time";

/**
 * 買った時刻の JST の日の番号。`jstDayStart` と同じ計算。定数は文に書き込み、cast で切り捨てる。
 * 値を渡すと、D1 が実数として渡したときに割り算が切り捨てにならないため。
 */
const purchasedDay = sql<number>`cast((${itemTable.purchasedAt} + ${sql.raw(String(JST_OFFSET_MS))}) / ${sql.raw(String(DAY_MS))} as integer)`;

/** 買ったものの条件。消した行は出さない。 */
const purchasedIn = (groupId: string) =>
  and(
    eq(itemTable.groupId, groupId),
    eq(itemTable.status, "purchased"),
    isNull(itemTable.deletedAt),
  );

/**
 * 買ったものの行と、買った人の今の表示名。抜けた人は null(画面は「抜けたメンバー」と出す。設計 §5.4)。
 * 呼ぶ側が where・orderBy を付ける。
 */
function selectPurchased() {
  return db
    .select({
      id: itemTable.id,
      name: itemTable.name,
      quantity: itemTable.quantity,
      unit: itemTable.unit,
      purchasedAt: sql<number>`${itemTable.purchasedAt}`,
      purchasedBy: memberTable.displayName,
    })
    .from(itemTable)
    .leftJoin(
      memberTable,
      and(
        eq(memberTable.organizationId, itemTable.groupId),
        eq(memberTable.userId, itemTable.purchasedBy),
      ),
    );
}

/**
 * 履歴の買ったもの(F-7.1・設計 §5.2)。買った日(JST)の新しい順に、買ったものが1つ以上ある日を14日分返す。
 * `before`(その日の JST の 0:00)を渡すと、それより前の14日分。まだ前があれば、次の `before` を返す。
 *
 * D1 は遠いので1つのクエリで読む。前があるかを知るため、15日目の行まで読んで捨てる。
 */
export async function purchaseLog(groupId: string, before: number | null): Promise<PurchaseLog> {
  const purchased = and(
    purchasedIn(groupId),
    before === null ? undefined : lt(itemTable.purchasedAt, before),
  );
  const days = db
    .selectDistinct({ day: purchasedDay })
    .from(itemTable)
    .where(purchased)
    .orderBy(desc(purchasedDay))
    .limit(LOG_DAYS_PER_PAGE + 1);
  const rows = await selectPurchased()
    .where(and(purchased, inArray(purchasedDay, days)))
    .orderBy(desc(itemTable.purchasedAt), asc(itemTable.id));

  const grouped: Array<LogDay> = [];
  for (const row of rows) {
    const dayStart = jstDayStart(row.purchasedAt);
    const last = grouped.at(-1);
    if (last?.dayStart === dayStart) {
      last.items.push(row);
    } else {
      grouped.push({ dayStart, items: [row] });
    }
  }
  const hasMore = grouped.length > LOG_DAYS_PER_PAGE;
  const shown = grouped.slice(0, LOG_DAYS_PER_PAGE);
  return { days: shown, nextBefore: hasMore ? (shown.at(-1)?.dayStart ?? null) : null };
}

/** PC のリストの右の列「最近買ったもの」(F-8.2・設計 §6.1)。新しく買った順に10件。 */
export function recentlyBought(groupId: string): Promise<Array<LogItem>> {
  return selectPurchased()
    .where(purchasedIn(groupId))
    .orderBy(desc(itemTable.purchasedAt), asc(itemTable.id))
    .limit(RECENTLY_BOUGHT_LIMIT);
}
