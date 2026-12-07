import { aiUsageTable, aiUserUsageTable } from "@schema";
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

/** 料理からの、グループごとと1人あたりの月(JST)の上限(設計 §8.4)。 */
export const DISH_GROUP_MONTHLY_LIMIT = 30;
export const DISH_USER_MONTHLY_LIMIT = 30;

/** 料理からで数えた枠。戻すときに、数えた月の行を指す。 */
export type DishClaim = { groupId: string; userId: string; month: string };

const uu = aiUserUsageTable;

/**
 * 料理からの回数を、グループ → 本人 → アプリ全体の順に1つずつ増やす(設計 §8.4)。
 * どれも1つの upsert の条件で上限を見るので、同時に押されても上限を超えない。
 * 途中で断られたら、先に増やした行を戻して null を返す。
 */
export async function claimDish(
  groupId: string,
  userId: string,
  now: number,
  appMonthlyLimit: number,
): Promise<DishClaim | null> {
  if (appMonthlyLimit < 1) {
    return null;
  }
  const claim = { groupId, userId, month: jstMonth(now) };
  if (!(await claimMonth("dishCount", groupId, claim.month, DISH_GROUP_MONTHLY_LIMIT))) {
    return null;
  }
  if (!(await claimDishUser(claim))) {
    await releaseMonth("dishCount", groupId, claim.month).run();
    return null;
  }
  if (!(await claimMonth("dishCount", APP_USAGE_ID, claim.month, appMonthlyLimit))) {
    await db.batch([releaseMonth("dishCount", groupId, claim.month), releaseDishUser(claim)]);
    return null;
  }
  return claim;
}

/** 数えた枠を戻す。Anthropic の API が返事の前にエラーを返したときだけ呼ぶ(設計 §8.4)。 */
export async function releaseDish(claim: DishClaim): Promise<void> {
  await db.batch([
    releaseMonth("dishCount", claim.groupId, claim.month),
    releaseDishUser(claim),
    releaseMonth("dishCount", APP_USAGE_ID, claim.month),
  ]);
}

/** 今月の残りの回数(F-6.8)。グループと本人の、少ないほう。アプリ全体の枠は運営の都合なので出さない。 */
export async function dishRemaining(groupId: string, userId: string, now: number): Promise<number> {
  const month = jstMonth(now);
  const [[group], [user]] = await Promise.all([
    db
      .select({ count: u.dishCount })
      .from(u)
      .where(and(eq(u.groupId, groupId), eq(u.month, month))),
    db
      .select({ count: uu.dishCount })
      .from(uu)
      .where(and(eq(uu.userId, userId), eq(uu.month, month))),
  ]);
  return Math.max(
    0,
    Math.min(
      DISH_GROUP_MONTHLY_LIMIT - (group?.count ?? 0),
      DISH_USER_MONTHLY_LIMIT - (user?.count ?? 0),
    ),
  );
}

type MonthCounter = "dishCount" | "recipeCount";

/** グループかアプリ全体の行の月の回数を、上限の手前なら1つ増やす。 */
async function claimMonth(
  counter: MonthCounter,
  groupId: string,
  month: string,
  limit: number,
): Promise<boolean> {
  const rows = await db
    .insert(u)
    .values({
      groupId,
      month,
      dishCount: 0,
      classifyCount: 0,
      classifyDay: null,
      classifyDayCount: 0,
      [counter]: 1,
    })
    .onConflictDoUpdate({
      target: [u.groupId, u.month],
      set: { [counter]: sql`${u[counter]} + 1` },
      setWhere: sql`${u[counter]} < ${limit}`,
    })
    .returning({ groupId: u.groupId });
  return rows.length > 0;
}

async function claimDishUser({ userId, month }: DishClaim): Promise<boolean> {
  const rows = await db
    .insert(uu)
    .values({ userId, month, dishCount: 1 })
    .onConflictDoUpdate({
      target: [uu.userId, uu.month],
      set: { dishCount: sql`${uu.dishCount} + 1` },
      setWhere: sql`${uu.dishCount} < ${DISH_USER_MONTHLY_LIMIT}`,
    })
    .returning({ userId: uu.userId });
  return rows.length > 0;
}

function releaseMonth(counter: MonthCounter, groupId: string, month: string) {
  return db
    .update(u)
    .set({ [counter]: sql`${u[counter]} - 1` })
    .where(and(eq(u.groupId, groupId), eq(u.month, month)));
}

function releaseDishUser({ userId, month }: DishClaim) {
  return db
    .update(uu)
    .set({ dishCount: sql`${uu.dishCount} - 1` })
    .where(and(eq(uu.userId, userId), eq(uu.month, month)));
}

/** レシピの、グループごとの月(JST)の上限(docs/specs/dish-recipe.md。仮決め)。 */
export const RECIPE_GROUP_MONTHLY_LIMIT = 60;

export type RecipeClaim = { groupId: string; month: string };

/** レシピの回数を、グループ → アプリ全体の順に1つずつ増やす。断られたら増やした分を戻して null を返す。 */
export async function claimRecipe(
  groupId: string,
  now: number,
  appMonthlyLimit: number,
): Promise<RecipeClaim | null> {
  if (appMonthlyLimit < 1) {
    return null;
  }
  const month = jstMonth(now);
  if (!(await claimMonth("recipeCount", groupId, month, RECIPE_GROUP_MONTHLY_LIMIT))) {
    return null;
  }
  if (!(await claimMonth("recipeCount", APP_USAGE_ID, month, appMonthlyLimit))) {
    await releaseMonth("recipeCount", groupId, month).run();
    return null;
  }
  return { groupId, month };
}

/** 数えた枠を戻す。Anthropic の API がエラーを返したときだけ呼ぶ(設計 §8.4)。 */
export async function releaseRecipe({ groupId, month }: RecipeClaim): Promise<void> {
  await db.batch([
    releaseMonth("recipeCount", groupId, month),
    releaseMonth("recipeCount", APP_USAGE_ID, month),
  ]);
}
