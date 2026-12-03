import { defineHandler } from "void";
import { requireMember } from "../../../../../../src/server/access";
import { itemResponse, restoreItem } from "../../../../../../src/server/items";
import { liveClientId } from "../../../../../../src/server/live";

/** 消した品目を戻す(F-3.7 の取り消し)。 */
export const POST = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  const itemId = c.req.param("itemId") ?? "";
  return itemResponse(c, await restoreItem(groupId, itemId, Date.now(), liveClientId(c)));
});
