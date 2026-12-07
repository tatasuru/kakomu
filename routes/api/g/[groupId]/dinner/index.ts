import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { decideDinner } from "../../../../../src/server/dinner";
import { decideDinnerSchema } from "../../../../../src/shared/dinner";

/** 今日の夕飯を決める(docs/specs/dinner.md)。もう決まっていれば書かずに、決まっている料理を返す。 */
export const POST = defineHandler.withValidator({ body: decideDinnerSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return decideDinner({ groupId, userId: user.id, request: body, now: Date.now() });
});
