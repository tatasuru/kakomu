import { dinnerAskTable, dinnerTable, dinnerVoteTable } from "@schema";
import { and, asc, db, desc, eq } from "void/db";
import { parseAskedDishes } from "../shared/dinnerAsk";
import type { NewsDinner } from "../shared/news";
import { jstDay, jstDayStart } from "../shared/time";
import { newsPeople } from "./news";

const a = dinnerAskTable;
const v = dinnerVoteTable;

/**
 * 「家族に聞く」(docs/specs/dinner.md)の質問と返事を、新しい日から返す。1日の質問が1件。
 * 質問は30日で消える(purge.ts)ので、出るのも30日分。
 */
export async function newsDinners(
  groupId: string,
  userId: string,
  now: number,
): Promise<Array<NewsDinner>> {
  const [asks, votes, person] = await Promise.all([
    db
      .select({
        day: a.day,
        dishes: a.dishes,
        askedBy: a.askedBy,
        askedAt: a.askedAt,
        decided: dinnerTable.dishName,
      })
      .from(a)
      .leftJoin(dinnerTable, and(eq(dinnerTable.groupId, a.groupId), eq(dinnerTable.day, a.day)))
      .where(eq(a.groupId, groupId))
      .orderBy(desc(a.day)),
    db
      .select({ day: v.day, userId: v.userId, dishKey: v.dishKey })
      .from(v)
      .where(eq(v.groupId, groupId))
      .orderBy(asc(v.votedAt), asc(v.userId)),
    newsPeople(groupId, userId),
  ]);
  return asks.map(({ day, askedBy, askedAt, decided, ...ask }) => {
    const dishes = parseAskedDishes(ask.dishes);
    return {
      dayStart: jstDayStart(askedAt),
      today: day === jstDay(now),
      from: person(askedBy),
      dishNames: dishes.map((dish) => dish.dishName),
      votes: votes
        .filter((vote) => vote.day === day)
        .map((vote) => ({
          person: person(vote.userId),
          dishName: dishes.find((dish) => dish.dishKey === vote.dishKey)?.dishName ?? "",
        })),
      decided,
    };
  });
}
