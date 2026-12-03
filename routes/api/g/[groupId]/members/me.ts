import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { leaveGroup, memberResponse, renameMe } from "../../../../../src/server/members";
import { renameRequestSchema } from "../../../../../src/shared/schemas";

/** グループの中の自分の表示名を変える(1〜12文字)。 */
export const PATCH = defineHandler.withValidator({ body: renameRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return memberResponse(c, await renameMe({ groupId, userId: user.id, ...body }));
});

/** 自分からグループを抜ける。最後のオーナーは 409(引き継いでから抜ける)。 */
export const DELETE = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return memberResponse(c, await leaveGroup(groupId, user.id));
});
