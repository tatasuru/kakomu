import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { leaveGroup, memberResponse, updateMe } from "../../../../../src/server/members";
import { updateMeRequestSchema } from "../../../../../src/shared/schemas";

/** グループの中の自分の表示名(1〜12文字)かアバターを変える。 */
export const PATCH = defineHandler.withValidator({ body: updateMeRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return memberResponse(c, await updateMe({ groupId, userId: user.id, changes: body }));
});

/** 自分からグループを抜ける。最後のオーナーは 409(引き継いでから抜ける)。 */
export const DELETE = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return memberResponse(c, await leaveGroup(groupId, user.id));
});
