import { defineHandler } from "void";
import { requireOwner } from "../../../../src/server/access";
import { memberResponse, transferOwnership } from "../../../../src/server/members";
import { transferRequestSchema } from "../../../../src/shared/schemas";

/** オーナーを引き継ぐ(F-2.8)。相手がオーナーになり、自分はメンバーになる。 */
export const PUT = defineHandler.withValidator({ body: transferRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireOwner(c, groupId);
  return memberResponse(
    c,
    await transferOwnership({ groupId, ownerUserId: user.id, memberId: body.memberId }),
  );
});
