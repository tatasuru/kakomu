import { dishLogTable, dishRecipeTable } from "@schema";
import { and, db, eq } from "void/db";
import { recipeSchema } from "../shared/recipe";
import type { Recipe } from "../shared/recipe";
import { cachedDish } from "./ai/dish";
import { generateRecipe } from "./ai/recipe";
import type { RecipeResult } from "./ai/recipe";
import { listStores } from "./stores";

type Dish = { dishName: string; dishKey: string; servings: number; recipe: Recipe | null };

/** つくった料理(dish_log)と、保存したレシピ。ほかのグループの料理と、無い id は null。 */
export async function findDish(groupId: string, dishId: string): Promise<Dish | null> {
  const [row] = await db
    .select({
      dishName: dishLogTable.dishName,
      dishKey: dishLogTable.dishKey,
      servings: dishLogTable.servings,
      recipe: dishRecipeTable.recipe,
    })
    .from(dishLogTable)
    .leftJoin(
      dishRecipeTable,
      and(
        eq(dishRecipeTable.groupId, dishLogTable.groupId),
        eq(dishRecipeTable.dishKey, dishLogTable.dishKey),
        eq(dishRecipeTable.servings, dishLogTable.servings),
      ),
    )
    .where(and(eq(dishLogTable.id, dishId), eq(dishLogTable.groupId, groupId)));
  if (!row) {
    return null;
  }
  const saved = row.recipe === null ? null : recipeSchema.safeParse(JSON.parse(row.recipe));
  return { ...row, recipe: saved?.data ?? null };
}

export type EnsureRecipeInput = {
  groupId: string;
  dishId: string;
  now: number;
  /** 保存したレシピがあっても作り直す。失敗したら前のレシピを残す。 */
  regenerate?: boolean;
};

/** つくった料理のレシピを返す。無ければ AI で作って保存する(docs/specs/dish-recipe.md)。 */
export async function ensureRecipe({
  groupId,
  dishId,
  now,
  regenerate = false,
}: EnsureRecipeInput): Promise<RecipeResult | { ok: false; reason: "not_found" }> {
  const dish = await findDish(groupId, dishId);
  if (!dish) {
    return { ok: false, reason: "not_found" };
  }
  if (dish.recipe && !regenerate) {
    return { ok: true, recipe: dish.recipe };
  }
  const { dishName, dishKey, servings } = dish;
  const stores = await listStores(groupId);
  const storeNames = stores.filter((store) => store.visible).map((store) => store.name);
  const cached = await cachedDish({ dishName, servings, storeNames, now });
  const ingredients = cached?.ingredients.map(({ name, amount }) => ({ name, amount })) ?? null;

  const result = await generateRecipe({ groupId, dishName, servings, ingredients, now });
  if (!result.ok) {
    return result;
  }
  const saved = { recipe: JSON.stringify(result.recipe), createdAt: now };
  const insert = db.insert(dishRecipeTable).values({ groupId, dishKey, servings, ...saved });
  if (regenerate) {
    await insert.onConflictDoUpdate({
      target: [dishRecipeTable.groupId, dishRecipeTable.dishKey, dishRecipeTable.servings],
      set: saved,
    });
    return result;
  }
  // 裏で作っている間に画面を開くと、2つ作ることがある。先に保存したほうを残し、どちらにもそれを返す。
  const inserted = await insert.onConflictDoNothing().returning({ key: dishRecipeTable.dishKey });
  if (inserted.length > 0) {
    return result;
  }
  const first = (await findDish(groupId, dishId))?.recipe;
  return first ? { ok: true, recipe: first } : result;
}
