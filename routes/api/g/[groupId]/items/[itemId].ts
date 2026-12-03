import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { deleteItem, itemResponse, updateItem } from "../../../../../src/server/items";
import { liveClientId } from "../../../../../src/server/live";
import { updateItemRequestSchema } from "../../../../../src/shared/schemas";

/** 品目の状態・売り場・数量のどれか1つを変える(設計 §6.6)。 */
export const PATCH = defineHandler.withValidator({ body: updateItemRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  const itemId = c.req.param("itemId") ?? "";
  return itemResponse(
    c,
    await updateItem({
      groupId,
      userId: user.id,
      itemId,
      change: body,
      now: Date.now(),
      clientId: liveClientId(c),
    }),
  );
});

/** 品目を消す(F-3.9)。取り消し(F-3.7)で戻せるように、行は残す。 */
export const DELETE = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  const itemId = c.req.param("itemId") ?? "";
  return itemResponse(c, await deleteItem(groupId, itemId, Date.now(), liveClientId(c)));
});
