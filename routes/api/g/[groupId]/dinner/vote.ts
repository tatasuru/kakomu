import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { voteDinner } from "../../../../../src/server/dinnerAsk";
import { voteDinnerSchema } from "../../../../../src/shared/dinnerAsk";

/** 聞かれた夕飯に「食べたい」と答える(docs/specs/dinner.md)。もう決まっていれば、何もしない。 */
export const POST = defineHandler.withValidator({ body: voteDinnerSchema })(async (c, { body }) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return voteDinner(groupId, user.id, body.dishKey, Date.now());
});
