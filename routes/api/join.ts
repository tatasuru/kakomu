import { defineHandler } from "void";
import { getAuth, requireAuth } from "void/auth";
import { JOIN_ERRORS, joinGroup } from "../../src/server/invites";
import { joinRequestSchema } from "../../src/shared/schemas";

/**
 * 招待コードでグループに入る(F-2.5。設計 §4.4)。Better Auth の add-member などはブラウザに開けていない。
 * 入れたら、そのグループをセッションのアクティブなグループにする(`/` の行き先になる)。
 */
export const POST = defineHandler.withValidator({ body: joinRequestSchema })(async (
  c,
  { body },
) => {
  const user = requireAuth(c);
  const result = await joinGroup({ userId: user.id, ...body, now: Date.now() });
  if (!result.ok) {
    const { status, message } = JOIN_ERRORS[result.reason];
    const groupId = result.reason === "already_member" ? result.groupId : undefined;
    return c.json({ message, groupId }, status);
  }
  await getAuth(c).api.setActiveOrganization({
    body: { organizationId: result.groupId },
    headers: c.req.raw.headers,
  });
  const { ok: _, ...joined } = result;
  return joined;
});
