import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { addItem } from "../../../../../src/server/addItem";
import { itemResponse, listItems } from "../../../../../src/server/items";
import { liveClientId } from "../../../../../src/server/live";
import { addItemRequestSchema } from "../../../../../src/shared/schemas";

/** リストの品目(買うもの全部と、今日の購入済み)と、覚えた品目(設計 §5.3・§6.7)。 */
export const GET = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  return listItems(groupId, Date.now());
});

/**
 * 品目を追加する(F-3.1・F-4)。同じ id の送り直しは、最初に入った品目を返す。
 * 同じ品目の買うものがあれば、その行に数を足して返す(F-4.4)。
 */
export const POST = defineHandler.withValidator({ body: addItemRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return itemResponse(
    c,
    await addItem({
      groupId,
      userId: user.id,
      request: body,
      now: Date.now(),
      clientId: liveClientId(c),
    }),
  );
});
