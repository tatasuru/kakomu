import { defineHandler } from "void";
import { requireMember } from "../../../../../../src/server/access";
import { liveClientId } from "../../../../../../src/server/live";
import { cancelRequest } from "../../../../../../src/server/requestCancel";
import { requestResponse } from "../../../../../../src/server/requests";
import { cancelRequestSchema } from "../../../../../../src/shared/schemas";

/** 依頼を取り消す。頼んだ本人だけ。引き受けた人か、頼んだ相手に通知を送る。 */
export const POST = defineHandler.withValidator({ body: cancelRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  const result = await cancelRequest({
    ...body,
    groupId,
    userId: user.id,
    requestId: c.req.param("requestId") ?? "",
    now: Date.now(),
    clientId: liveClientId(c),
  });
  return requestResponse(c, result);
});
