import { aiUsageTable } from "@schema";
import { and, db, eq, sql } from "void/db";
import { jstDay, jstMonth } from "../../shared/time";

/** ai_usage のアプリ全体の行の group_id(設計 §5.1)。 */
export const APP_USAGE_ID = "__app__";

/** 振り分けの、グループごとの1日(JST)の上限(設計 §8.4。仮決め)。 */
export const CLASSIFY_DAILY_LIMIT = 50;

/** 振り分けで数えた枠。戻すときに、数えた月と日の行を指す。 */
export type ClassifyClaim = { groupId: string; month: string; day: string };

const u = aiUsageTable;

/**
 * 振り分けの回数を、グループの日次 → アプリ全体の月の順に1つずつ増やす(設計 §8.4)。
 * どちらも1つの upsert の条件で上限を見るので、同時に呼ばれても上限を超えない。
 * アプリ全体で断られたら、先に増やしたグループの分を戻して null を返す。
 */
export async function claimClassify(
  groupId: string,
  now: number,
  appMonthlyLimit: number,
): Promise<ClassifyClaim | null> {
  if (appMonthlyLimit < 1) {
    return null;
  }
  const claim = { groupId, month: jstMonth(now), day: jstDay(now) };
  if (!(await claimGroupDay(claim))) {
    return null;
  }
  if (!(await claimAppMonth(claim.month, appMonthlyLimit))) {
    await releaseGroupDay(claim);
    return null;
  }
  return claim;
}

/** 数えた枠を戻す。Anthropic の API が返事の前にエラーを返したときだけ呼ぶ(設計 §8.4)。 */
export async function releaseClassify(claim: ClassifyClaim): Promise<void> {
  await db.batch([
    releaseGroupDay(claim),
    db
      .update(u)
      .set({ classifyCount: sql`${u.classifyCount} - 1` })
      .where(and(eq(u.groupId, APP_USAGE_ID), eq(u.month, claim.month))),
  ]);
}

/** グループの日次を増やす。日が替わっていたら、同じ文の中で1から数え直す。 */
async function claimGroupDay({ groupId, month, day }: ClassifyClaim): Promise<boolean> {
  const rows = await db
    .insert(u)
    .values({
      groupId,
      month,
      dishCount: 0,
      classifyCount: 1,
      classifyDay: day,
      classifyDayCount: 1,
    })
    .onConflictDoUpdate({
      target: [u.groupId, u.month],
      set: {
        classifyCount: sql`${u.classifyCount} + 1`,
        classifyDayCount: sql`case when ${u.classifyDay} = ${day} then ${u.classifyDayCount} + 1 else 1 end`,
        classifyDay: day,
      },
      setWhere: sql`${u.classifyDay} is not ${day} or ${u.classifyDayCount} < ${CLASSIFY_DAILY_LIMIT}`,
    })
    .returning({ groupId: u.groupId });
  return rows.length > 0;
}

async function claimAppMonth(month: string, limit: number): Promise<boolean> {
  const rows = await db
    .insert(u)
    .values({
      groupId: APP_USAGE_ID,
      month,
      dishCount: 0,
      classifyCount: 1,
      classifyDay: null,
      classifyDayCount: 0,
    })
    .onConflictDoUpdate({
      target: [u.groupId, u.month],
      set: { classifyCount: sql`${u.classifyCount} + 1` },
      setWhere: sql`${u.classifyCount} < ${limit}`,
    })
    .returning({ groupId: u.groupId });
  return rows.length > 0;
}

/** 日が替わった後に戻すときは、その日の数を減らさない(数えた日の分はもう残っていない)。 */
function releaseGroupDay({ groupId, month, day }: ClassifyClaim) {
  return db
    .update(u)
    .set({
      classifyCount: sql`${u.classifyCount} - 1`,
      classifyDayCount: sql`case when ${u.classifyDay} = ${day} then ${u.classifyDayCount} - 1 else ${u.classifyDayCount} end`,
    })
    .where(and(eq(u.groupId, groupId), eq(u.month, month)));
}
