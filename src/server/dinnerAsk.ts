import { memberTable } from "@auth-schema";
import { dinnerAskTable, dinnerNoticeTable, dinnerTable, dinnerVoteTable } from "@schema";
import { and, asc, db, eq, ne, sql } from "void/db";
import type { SQL } from "void/db";
import { toAvatar } from "../shared/avatars";
import { parseAskedDishes } from "../shared/dinnerAsk";
import type { DinnerAsk } from "../shared/dinnerAsk";
import type { DishRequest } from "../shared/dish";
import { groupHome } from "../shared/home";
import { nameKey } from "../shared/normalize";
import { UNNAMED_MEMBER } from "../shared/requests";
import { jstDay } from "../shared/time";
import { groupLiveEpoch, publishToGroup } from "./live";
import { bestEffort, memberName, notifyMembers } from "./requestNotify";

// 「家族に聞く」(docs/specs/dinner.md)。聞く・答える・決まったことの通知。

const a = dinnerAskTable;
const v = dinnerVoteTable;
const d = dinnerTable;
const n = dinnerNoticeTable;

const askOf = (groupId: string, day: string) => and(eq(a.groupId, groupId), eq(a.day, day));

const undecided = (groupId: string, day: string) =>
  sql`not exists (select 1 from dinner d where d.group_id = ${groupId} and d.day = ${day})`;

/** 今日の夕飯が変わったことを、グループの開いている画面に流す。画面は読み直す。 */
async function publishDinner(groupId: string): Promise<void> {
  const liveEpoch = await groupLiveEpoch(groupId);
  if (liveEpoch !== null) {
    await publishToGroup(groupId, liveEpoch, { type: "dinner" });
  }
}

/** その人以外のメンバーに、その人の名前で送る。押すと料理・食材を開く。 */
async function notifyOthers(groupId: string, fromUserId: string, body: string): Promise<void> {
  const others = await db
    .select({ userId: memberTable.userId })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), ne(memberTable.userId, fromUserId)));
  await notifyFrom(
    groupId,
    fromUserId,
    others.map((member) => member.userId),
    body,
  );
}

const notifyFrom = async (groupId: string, from: string, to: Array<string>, body: string) =>
  notifyMembers(groupId, to, {
    title: `${await memberName(groupId, from)}さん`,
    body,
    url: groupHome(groupId),
  });

/** 今日の「家族に聞く」。聞いていなければ null。抜けた人の返事は出さない。 */
export async function dinnerAsk(
  groupId: string,
  userId: string,
  now: number,
): Promise<DinnerAsk | null> {
  const day = jstDay(now);
  const [[ask], votes] = await Promise.all([
    db
      .select({ dishes: a.dishes, askedBy: a.askedBy, name: memberTable.displayName })
      .from(a)
      .leftJoin(
        memberTable,
        and(eq(memberTable.organizationId, a.groupId), eq(memberTable.userId, a.askedBy)),
      )
      .where(askOf(groupId, day)),
    db
      .select({
        userId: v.userId,
        name: memberTable.displayName,
        avatar: memberTable.avatar,
        dishKey: v.dishKey,
      })
      .from(v)
      .innerJoin(
        memberTable,
        and(eq(memberTable.organizationId, v.groupId), eq(memberTable.userId, v.userId)),
      )
      .where(and(eq(v.groupId, groupId), eq(v.day, day)))
      .orderBy(asc(v.votedAt), asc(v.userId)),
  ]);
  return ask
    ? {
        by: ask.name || UNNAMED_MEMBER,
        mine: ask.askedBy === userId,
        dishes: parseAskedDishes(ask.dishes),
        votes: votes.map(({ userId: voter, name, avatar, dishKey }) => ({
          name: name || UNNAMED_MEMBER,
          avatar: toAvatar(avatar),
          dishKey,
          mine: voter === userId,
        })),
      }
    : null;
}

/** 料理・食材のタブの印。ほかの人が聞いていて、まだ決まらず、自分が答えていないとき true。 */
export async function dinnerWaiting(
  groupId: string,
  userId: string,
  now: number,
): Promise<boolean> {
  const day = jstDay(now);
  const answered = sql`exists (
    select 1 from dinner_vote v where v.group_id = ${groupId} and v.day = ${day} and v.user_id = ${userId}
  )`;
  const waiting = and(
    askOf(groupId, day),
    sql`${a.askedBy} is not ${userId} and not ${answered}`,
    undecided(groupId, day),
  );
  return (await db.$count(a, waiting)) > 0;
}

/** 家族に聞く。今日まだ聞いていなくて、夕飯も決まっていないときだけ書いて、ほかの全員に通知する。 */
export async function askDinner(
  groupId: string,
  userId: string,
  requests: ReadonlyArray<DishRequest>,
  now: number,
): Promise<{ asked: boolean }> {
  const day = jstDay(now);
  const dishes = requests.map(({ dishName, servings }) => ({
    dishName,
    dishKey: nameKey(dishName),
    servings,
  }));
  // 列の並びは dinner_ask 表の定義の順。
  const rows = await db
    .insert(a)
    .select(
      sql`select ${groupId}, ${day}, ${JSON.stringify(dishes)}, ${userId}, ${now}, null
        where ${undecided(groupId, day)}`,
    )
    .onConflictDoNothing()
    .returning({ day: a.day });
  if (rows.length === 0) {
    return { asked: false };
  }
  await bestEffort("夕飯の質問", async () => {
    await publishDinner(groupId);
    const names = dishes.map((dish) => dish.dishName).join("・");
    await notifyOthers(groupId, userId, `今日の夕飯、どれがいい？ ${names}`);
  });
  return { asked: true };
}

/**
 * 「食べたい」と答える。聞かれた料理で、まだ決まっていないときだけ書く。聞いた人は答えない(そのまま決められる)。
 * 聞いた人への通知は、1人につき最初の1回だけ。選び直しでは送らない。
 */
export async function voteDinner(
  groupId: string,
  userId: string,
  dishKey: string,
  now: number,
): Promise<{ voted: boolean }> {
  const day = jstDay(now);
  const open: SQL = sql`exists (
      select 1 from dinner_ask q, json_each(q.dishes) j
      where q.group_id = ${groupId} and q.day = ${day} and q.asked_by is not ${userId}
        and json_extract(j.value, '$.dishKey') = ${dishKey}
    ) and ${undecided(groupId, day)}`;
  // 列の並びは dinner_vote 表の定義の順。
  const first = await db
    .insert(v)
    .select(sql`select ${groupId}, ${day}, ${userId}, ${dishKey}, ${now} where ${open}`)
    .onConflictDoNothing()
    .returning({ day: v.day });
  const changed =
    first.length > 0
      ? first
      : await db
          .update(v)
          .set({ dishKey, votedAt: now })
          .where(and(eq(v.groupId, groupId), eq(v.day, day), eq(v.userId, userId), open))
          .returning({ day: v.day });
  if (changed.length === 0) {
    return { voted: false };
  }
  await bestEffort("夕飯の返事", async () => {
    await publishDinner(groupId);
    const [ask] = first.length > 0 ? await db.select().from(a).where(askOf(groupId, day)) : [];
    if (ask?.askedBy) {
      const dishes = parseAskedDishes(ask.dishes);
      const dishName = dishes.find((dish) => dish.dishKey === dishKey)?.dishName ?? "";
      await notifyFrom(groupId, userId, [ask.askedBy], `${dishName}が食べたい`);
    }
  });
  return { voted: true };
}

/**
 * 今日の夕飯を決めた・やめた後に呼ぶ。開いている画面に流し、決まっていれば、決めた人以外に通知する。
 * 前に知らせた料理と同じなら送らない。やめただけのときも送らず、次の料理が決まったときに「変わりました」と送る。
 */
export async function announceDinner(groupId: string, now: number): Promise<void> {
  await publishDinner(groupId);
  const day = jstDay(now);
  const [row] = await db
    .select({
      dishName: d.dishName,
      dishKey: d.dishKey,
      decidedBy: d.decidedBy,
      noticed: n.dishKey,
    })
    .from(d)
    .leftJoin(n, and(eq(n.groupId, d.groupId), eq(n.day, d.day)))
    .where(and(eq(d.groupId, groupId), eq(d.day, day)));
  if (!row?.decidedBy) {
    return;
  }
  const { dishKey } = row;
  // 同時に呼ばれても、知らせるのは1回にする。
  const claimed = await db
    .insert(n)
    .values({ groupId, day, dishKey })
    .onConflictDoUpdate({
      target: [n.groupId, n.day],
      set: { dishKey },
      setWhere: ne(n.dishKey, dishKey),
    })
    .returning({ day: n.day });
  if (claimed.length > 0) {
    const changed = row.noticed === null ? "" : "に変わりました";
    await notifyOthers(groupId, row.decidedBy, `今日の夕飯は${row.dishName}${changed}`);
  }
}
