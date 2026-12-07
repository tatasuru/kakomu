import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { dropDinner } from "../../../../../src/server/dinner";
import { liveClientId } from "../../../../../src/server/live";
import { dropDinnerSchema } from "../../../../../src/shared/dinner";

/** 今日の夕飯をやめる(docs/specs/dinner.md)。リストの材料は、消すか残すかを選ぶ。 */
export const POST = defineHandler.withValidator({ body: dropDinnerSchema })(async (c, { body }) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  return dropDinner({ groupId, request: body, now: Date.now(), clientId: liveClientId(c) });
});
