import { defineHandler } from "void";
import { z } from "zod";
import { requireMember } from "../../../../src/server/access";
import { purchaseLog } from "../../../../src/server/log";

/** 履歴の「もっと見る」(F-7.1)。`before`(JST の日の 0:00)より前の、買ったものがある14日分。 */
export const GET = defineHandler.withValidator({
  query: z.object({ before: z.coerce.number().int().nonnegative() }).strict(),
})(async (c, { query }) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  return purchaseLog(groupId, query.before);
});
