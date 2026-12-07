import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { keepRunning } from "../../../../../src/server/background";
import { addDishItems } from "../../../../../src/server/dish";
import { ITEM_ERRORS } from "../../../../../src/server/items";
import { liveClientId } from "../../../../../src/server/live";
import { ensureRecipe } from "../../../../../src/server/recipe";
import { bulkAddRequestSchema } from "../../../../../src/shared/dish";

/**
 * 料理からで選んだ品目を、料理名を付けてまとめてリストに入れる(F-6.6・設計 §8.2)。つくった料理を1行残す。
 * 同じ id の送り直しは、最初に入れた品目を返す。
 */
export const POST = defineHandler.withValidator({ body: bulkAddRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  const result = await addDishItems({
    groupId,
    userId: user.id,
    request: body,
    now: Date.now(),
    clientId: liveClientId(c),
  });
  if (result.ok) {
    // レシピは応答の後に作る(docs/specs/dish-recipe.md)。作れなければ、レシピの画面を開いたときに作る。
    keepRunning(c, ensureRecipe({ groupId, dishId: body.id, now: Date.now() }));
    return { items: result.items, tonight: result.tonight };
  }
  const { status, message } = ITEM_ERRORS[result.reason];
  return c.json({ message }, status);
});
