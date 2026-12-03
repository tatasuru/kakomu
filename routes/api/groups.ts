import { defineHandler } from "void";
import { getAuth, requireAuth } from "void/auth";
import { createGroup, GROUP_LIMIT_MESSAGE } from "../../src/server/groups";
import { createGroupRequestSchema } from "../../src/shared/schemas";

/** グループをつくる(F-2.1・F-2.2。設計 §4.2)。Better Auth の /organization/create はブラウザに開けていない。 */
export const POST = defineHandler.withValidator({ body: createGroupRequestSchema })(async (
  c,
  { body },
) => {
  const user = requireAuth(c);
  const result = await createGroup(
    { userId: user.id, ...body, now: Date.now() },
    // セッションの見出しを渡すと、Better Auth がその人をオーナーにし、アクティブなグループを切り替える。
    (name, slug) =>
      getAuth(c).api.createOrganization({ body: { name, slug }, headers: c.req.raw.headers }),
  );
  if (!result.ok) {
    return c.json({ message: GROUP_LIMIT_MESSAGE }, 403);
  }
  return { groupId: result.groupId };
});
