import { dinnerTable, dishLogTable } from "@schema";
import { db, eq } from "void/db";
import type { DropDinnerRequest } from "../../shared/dinner";
import { nameKey } from "../../shared/normalize";
import { decideDinner, dropDinner } from "../dinner";
import { addDishItems } from "../dish";
import { HOUR, NOW, rowsOf } from "./itemRows";

// テスト専用。今日の夕飯のテストの共通の準備。グループと人は itemRows の home(tatsu)と others(other)。
type GroupId = "home" | "others";
const USERS = { home: "tatsu", others: "other" };
// NOW は JST の 2026-12-03 12:00。
export const TOMORROW = NOW + 24 * HOUR;

export const decide = (dishName: string, now = NOW, groupId: GroupId = "home") =>
  decideDinner({ groupId, userId: USERS[groupId], request: { dishName, servings: 3 }, now });

export const drop = (
  dishName: string,
  items: DropDinnerRequest["items"],
  now = NOW,
  groupId: GroupId = "home",
) => dropDinner({ groupId, request: { dishKey: nameKey(dishName), items }, now });

export const requestOf = (dishName: string, names: Array<string>, servings = 4) => ({
  id: crypto.randomUUID(),
  dishName,
  servings,
  items: names.map((name) => ({
    id: crypto.randomUUID(),
    name,
    quantity: 1,
    unit: "個" as const,
    storeId: null,
  })),
});

/** 料理からで材料を入れ、dish_log の id・この追加で夕飯が決まったか・品目を返す。 */
export async function addDish(
  request: ReturnType<typeof requestOf>,
  now = NOW,
  groupId: GroupId = "home",
) {
  const result = await addDishItems({ groupId, userId: USERS[groupId], request, now });
  if (!result.ok) {
    throw new Error(`材料を入れられなかった: ${result.reason}`);
  }
  return { id: request.id, tonight: result.tonight, items: result.items };
}

export const dinnersOf = (groupId: GroupId) =>
  db.select().from(dinnerTable).where(eq(dinnerTable.groupId, groupId));

export const canceledAt = async (id: string) =>
  (await db.select().from(dishLogTable).where(eq(dishLogTable.id, id)))[0]?.canceledAt;

/** リストに残っている(消していない)品目の名前。 */
export const liveNames = async (groupId: GroupId = "home") =>
  (await rowsOf(groupId)).filter((item) => item.deletedAt === null).map((item) => item.name);
