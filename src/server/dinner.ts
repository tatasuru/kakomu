import { dinnerTable, dishLogTable, itemAddTable, itemTable } from "@schema";
import { and, db, desc, eq, isNull, sql } from "void/db";
import type { SQL } from "void/db";
import { dinnerCandidates, otherDishes } from "../shared/dinner";
import type { DropDinnerRequest, OtherDish, Tonight } from "../shared/dinner";
import type { DishRequest } from "../shared/dish";
import { nameKey } from "../shared/normalize";
import { DAY_MS, jstDay } from "../shared/time";
import { WRITTEN_COLUMNS, publishDeletedItems } from "./items";

/** 候補を選ぶために読む、つくった料理と夕飯の数。1日1件なら1年より長い。 */
const HISTORY_ROWS = 500;

/** 夕飯にしていない料理の材料がまだリストにあれば、この期間は、その料理に決めたときにつなぐ。 */
const REATTACH_MS = 7 * DAY_MS;

const d = dinnerTable;

/** そのグループの、その日の夕飯。 */
const ofDay = (groupId: string, day: string) => and(eq(d.groupId, groupId), eq(d.day, day));

/** その夕飯の材料をリストに入れた追加(dish_log の id)。 */
const addedLog = (dinner: SQL | undefined) =>
  sql`(select ${d.dishLogId} from ${d} where ${dinner})`;

/**
 * その夕飯の材料として入れた品目の表(`item_id`・`created_here`)。追加より前からあって、数を足した品目も入る。
 * `created_here` は、その追加がつくり、ほかの追加が足していない品目。夕飯をやめるときに消してよいのはこれだけ。
 * `item.dish_name` は、前からあった品目にも付くので使わない。
 */
const linkedItems = (groupId: string, dinner: SQL | undefined) => sql`(
  select a.item_id, count(*) = 1 and max(a.id) = a.item_id as created_here
  from item_add a
  where a.group_id = ${groupId}
    and a.item_id in (
      select b.item_id from item_add b
      where b.group_id = ${groupId} and b.dish_log_id = ${addedLog(dinner)}
    )
  group by a.item_id
)`;

const countIf = (condition: SQL) => sql<number>`count(case when ${condition} then 1 end)`;

/** 今日の夕飯の状態(docs/specs/dinner.md)。決まっていなければ候補を返す。others は、夕飯のほかに材料を追加した料理。 */
export async function tonight(
  groupId: string,
  now: number,
): Promise<Tonight & { others: Array<OtherDish> }> {
  const day = jstDay(now);
  const toBuy = eq(itemTable.status, "to_buy");
  const [dinners, logs, [items]] = await Promise.all([
    db
      .select({
        day: d.day,
        dishName: d.dishName,
        dishKey: d.dishKey,
        servings: d.servings,
        dishLogId: d.dishLogId,
      })
      .from(d)
      .where(eq(d.groupId, groupId))
      .orderBy(desc(d.day))
      .limit(HISTORY_ROWS),
    db
      .select({
        id: dishLogTable.id,
        dishName: dishLogTable.dishName,
        dishKey: dishLogTable.dishKey,
        servings: dishLogTable.servings,
        createdAt: dishLogTable.createdAt,
        canceledAt: dishLogTable.canceledAt,
      })
      .from(dishLogTable)
      .where(eq(dishLogTable.groupId, groupId))
      .orderBy(desc(dishLogTable.createdAt), desc(dishLogTable.id))
      .limit(HISTORY_ROWS),
    db
      .select({
        remaining: countIf(toBuy),
        bought: countIf(eq(itemTable.status, "purchased")),
        removable: countIf(sql`${toBuy} and l.created_here`),
      })
      .from(itemTable)
      .innerJoin(
        sql`${linkedItems(groupId, ofDay(groupId, day))} l`,
        sql`l.item_id = ${itemTable.id}`,
      )
      .where(and(eq(itemTable.groupId, groupId), isNull(itemTable.deletedAt))),
  ]);

  const others = otherDishes({ logs, dinners }, now);
  const today = dinners.find((dinner) => dinner.day === day);
  if (!today) {
    return { others, state: "undecided", candidates: dinnerCandidates({ logs, dinners }, now) };
  }
  const { dishName, dishKey, servings } = today;
  // 材料をまだ入れていなければ、前に作ったときのレシピを開けるようにする。
  const recipe = today.dishLogId ?? logs.find((log) => log.dishKey === dishKey)?.id ?? null;
  const dinner = { others, dishName, dishKey, servings, dishLogId: recipe };
  if (items.remaining > 0) {
    const { remaining, removable } = items;
    return { ...dinner, state: "shopping", remaining, removable };
  }
  return { ...dinner, state: items.bought > 0 ? "ready" : "decided" };
}

export type DecideDinnerInput = {
  groupId: string;
  userId: string;
  request: DishRequest;
  now: number;
};

/**
 * 今日の夕飯を決め、今決まっている料理を返す。もう決まっていれば何も書かない(同時に押しても、先の1つに決まる)。
 * 同じ料理の材料を前に追加していて、まだ夕飯にしていなければ(やめた分も)、その追加につなぎ、作る料理に戻す。
 */
export async function decideDinner({
  groupId,
  userId,
  request: { dishName, servings },
  now,
}: DecideDinnerInput): Promise<{ dishName: string; dishKey: string }> {
  const day = jstDay(now);
  const dishKey = nameKey(dishName);
  const kept = sql<string>`(
    select g.id from dish_log g
    where g.group_id = ${groupId} and g.dish_key = ${dishKey}
      and g.created_at > ${now - REATTACH_MS}
      and not exists (select 1 from dinner e where e.group_id = ${groupId} and e.dish_log_id = g.id)
      and exists (
        select 1 from item_add a join item i on i.id = a.item_id
        where a.dish_log_id = g.id and a.group_id = ${groupId}
          and i.group_id = ${groupId} and i.deleted_at is null
      )
    order by g.created_at desc, g.id desc
    limit 1
  )`;
  const [, , [current]] = await db.batch([
    db
      .insert(d)
      .values({
        groupId,
        day,
        dishName,
        dishKey,
        servings,
        dishLogId: kept,
        decidedBy: userId,
        decidedAt: now,
      })
      .onConflictDoNothing(),
    markCanceled(groupId, ofDay(groupId, day), null),
    db.select({ dishName: d.dishName, dishKey: d.dishKey }).from(d).where(ofDay(groupId, day)),
  ]);
  return current;
}

const logOf = (groupId: string, dinner: SQL | undefined) =>
  and(eq(dishLogTable.groupId, groupId), sql`${dishLogTable.id} = ${addedLog(dinner)}`);

/** 夕飯が指す dish_log の、やめた時刻を書く。null なら、作る料理に戻す。 */
function markCanceled(groupId: string, dinner: SQL | undefined, canceledAt: number | null) {
  return db.update(dishLogTable).set({ canceledAt }).where(logOf(groupId, dinner));
}

export type DropDinnerInput = {
  groupId: string;
  request: DropDinnerRequest;
  now: number;
  /** 操作した画面の id。その画面は自分の通知を無視する。 */
  clientId?: string | null;
};

/**
 * 今日の夕飯をやめ、やめたか(dropped)と、リストから消した品目の数を返す。今の夕飯が dishKey の料理のときだけ書く(2回送っても同じ結果になる)。
 * items が remove なら、その夕飯のために足してまだ買っていない品目を消す。買った品目と、前からあった品目は残す。
 * このとき作った料理の記録(dish_log)も消し、レシピを開けなくする。残した品目は材料から外す。
 * keep なら、残した材料で作れるように、記録もレシピも残す。
 */
export async function dropDinner({
  groupId,
  request: { dishKey, items },
  now,
  clientId = null,
}: DropDinnerInput): Promise<{ dropped: boolean; removed: number }> {
  const dinner = and(ofDay(groupId, jstDay(now)), eq(d.dishKey, dishKey));
  const [rows, , , dinners] = await db.batch([
    db
      .update(itemTable)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(itemTable.groupId, groupId),
          eq(itemTable.status, "to_buy"),
          isNull(itemTable.deletedAt),
          sql`${itemTable.id} in (
            select l.item_id from ${linkedItems(groupId, dinner)} l where l.created_here and ${items} = 'remove'
          )`,
        ),
      )
      .returning(WRITTEN_COLUMNS),
    db
      .update(itemAddTable)
      .set({ dishLogId: null })
      .where(
        and(
          eq(itemAddTable.groupId, groupId),
          sql`${itemAddTable.dishLogId} = ${addedLog(dinner)} and ${items} = 'remove'`,
        ),
      ),
    items === "remove"
      ? db.delete(dishLogTable).where(logOf(groupId, dinner))
      : markCanceled(groupId, dinner, now),
    db.delete(d).where(dinner).returning({ day: d.day }),
  ]);
  await publishDeletedItems(groupId, rows, now, clientId);
  return { dropped: dinners.length > 0, removed: rows.length };
}

export type AddedDish = {
  groupId: string;
  userId: string;
  dishLogId: string;
  dishName: string;
  servings: number;
  now: number;
};

/**
 * 料理からの追加と同じ batch に入れる文。今日の夕飯が決まっていなければ、この料理に決める。
 * 同じ料理に決まっていれば、この追加を指す。別の料理に決まっていれば、何もしない。
 */
export function dinnerOfAddedDish({
  groupId,
  userId,
  dishLogId,
  dishName,
  servings,
  now,
}: AddedDish) {
  const dishKey = nameKey(dishName);
  return db
    .insert(d)
    .values({
      groupId,
      day: jstDay(now),
      dishName,
      dishKey,
      servings,
      dishLogId,
      decidedBy: userId,
      decidedAt: now,
    })
    .onConflictDoUpdate({
      target: [d.groupId, d.day],
      set: { dishLogId, servings },
      setWhere: eq(d.dishKey, dishKey),
    });
}

/**
 * この追加で今日の夕飯が決まったか。決めたのが追加と同じ時刻かで見るので、送り直しにも同じ答えを返す。
 * 先に決まっていた料理に材料を足しただけなら false。
 */
export async function decidedByAddedDish(
  groupId: string,
  dishLogId: string,
  now: number,
): Promise<boolean> {
  const [row] = await db
    .select({ day: d.day })
    .from(d)
    .innerJoin(dishLogTable, eq(dishLogTable.id, d.dishLogId))
    .where(
      and(
        ofDay(groupId, jstDay(now)),
        eq(d.dishLogId, dishLogId),
        eq(d.decidedAt, dishLogTable.createdAt),
      ),
    );
  return row !== undefined;
}
