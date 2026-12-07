import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { askDinner } from "../../../../../src/server/dinnerAsk";
import { askDinnerSchema } from "../../../../../src/shared/dinnerAsk";

/** 今日の夕飯を家族に聞く(docs/specs/dinner.md)。もう聞いたか決まっていれば、何もしない。 */
export const POST = defineHandler.withValidator({ body: askDinnerSchema })(async (c, { body }) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return askDinner(groupId, user.id, body.dishes, Date.now());
});
