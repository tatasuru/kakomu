import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { keepRunning } from "../../../../../src/server/background";
import { dropDinner } from "../../../../../src/server/dinner";
import { announceDinner } from "../../../../../src/server/dinnerAsk";
import { liveClientId } from "../../../../../src/server/live";
import { dropDinnerSchema } from "../../../../../src/shared/dinner";

/** 今日の夕飯をやめる(docs/specs/dinner.md)。リストの材料は、消すか残すかを選ぶ。 */
export const POST = defineHandler.withValidator({ body: dropDinnerSchema })(async (c, { body }) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  const now = Date.now();
  const result = await dropDinner({ groupId, request: body, now, clientId: liveClientId(c) });
  // 開いている画面には応答の後に流し、押した人を待たせない。
  if (result.dropped) {
    keepRunning(c, announceDinner(groupId, now));
  }
  return result;
});
