import { defineHandler } from "void";
import { requireOwner } from "../../../../../src/server/access";
import { memberResponse, removeMember } from "../../../../../src/server/members";

/** オーナーがメンバーを外す(F-2.8)。グループの有効な招待コードも取り消す。自分は外せない(抜けるのは me)。 */
export const DELETE = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireOwner(c, groupId);
  const memberId = c.req.param("memberId") ?? "";
  return memberResponse(
    c,
    await removeMember({ groupId, ownerUserId: user.id, memberId, now: Date.now() }),
  );
});
