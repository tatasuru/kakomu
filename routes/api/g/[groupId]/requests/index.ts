import { defineHandler } from "void";
import { requireMember } from "../../../../../src/server/access";
import { liveClientId } from "../../../../../src/server/live";
import { createRequest, requestResponse } from "../../../../../src/server/requests";
import { createRequestSchema } from "../../../../../src/shared/schemas";

/** 品目を家族に頼む(docs/specs/web-push.md)。相手に通知を送る。 */
export const POST = defineHandler.withValidator({ body: createRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  return requestResponse(
    c,
    await createRequest({
      groupId,
      userId: user.id,
      request: body,
      now: Date.now(),
      clientId: liveClientId(c),
    }),
  );
});
