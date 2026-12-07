import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { keepRunning } from "../../../../../src/server/background";
import { decideDinner } from "../../../../../src/server/dinner";
import { announceDinner } from "../../../../../src/server/dinnerAsk";
import { decideDinnerSchema } from "../../../../../src/shared/dinner";
import { nameKey } from "../../../../../src/shared/normalize";

/** 今日の夕飯を決める(docs/specs/dinner.md)。もう決まっていれば書かずに、決まっている料理を返す。 */
export const POST = defineHandler.withValidator({ body: decideDinnerSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  const now = Date.now();
  const result = await decideDinner({ groupId, userId: user.id, request: body, now });
  // もう別の料理に決まっていたら、何も変わっていない。通知は応答の後に送り、押した人を待たせない。
  if (result.dishKey === nameKey(body.dishName)) {
    keepRunning(c, announceDinner(groupId, now));
  }
  return result;
});
