import { z } from "zod";
import { DISH_ITEMS_MAX } from "./dish";

/** 手順の数の上限。 */
export const RECIPE_STEPS_MAX = 10;

/** レシピ(docs/specs/dish-recipe.md)。AI に返させる形と、dish_recipe に保存する形を兼ねる。 */
export const recipeSchema = z.object({
  ingredients: z.array(z.object({ name: z.string(), amount: z.string() })).max(DISH_ITEMS_MAX),
  steps: z.array(z.string()).min(1).max(RECIPE_STEPS_MAX),
});

export type Recipe = z.infer<typeof recipeSchema>;

/** POST /api/g/:groupId/dishes/:dishId/recipe の body。 */
export const recipeRequestSchema = z.object({ regenerate: z.boolean() }).strict();
