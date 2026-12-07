import { defineHandler } from "void";
import { requireMember } from "../../../../../../src/server/access";
import { ensureRecipe } from "../../../../../../src/server/recipe";
import { recipeRequestSchema } from "../../../../../../src/shared/recipe";

const ERRORS = {
  not_found: { status: 404, message: "この料理は見つかりません" },
  limit: { status: 429, message: "今月はこれ以上レシピを作れません。来月1日に戻ります" },
  failed: { status: 503, message: "レシピを作れませんでした。もう一度お試しください" },
} as const;

/** つくった料理のレシピを返す。無ければ AI で作る。regenerate なら作り直す(docs/specs/dish-recipe.md)。 */
export const POST = defineHandler.withValidator({ body: recipeRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  const result = await ensureRecipe({
    groupId,
    dishId: c.req.param("dishId") ?? "",
    now: Date.now(),
    regenerate: body.regenerate,
  });
  if (result.ok) {
    return { recipe: result.recipe };
  }
  const { status, message } = ERRORS[result.reason];
  return c.json({ message }, status);
});
