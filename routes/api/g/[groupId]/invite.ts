import { defineHandler } from "void";
import { requireOwner } from "../../../../src/server/access";
import { reissueInvite } from "../../../../src/server/invites";

/** 招待コードを出し直す(F-2.6)。オーナーだけ。今のコードは取り消され、使えなくなる。 */
export const POST = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireOwner(c, groupId);
  return reissueInvite(groupId, user.id, Date.now());
});
