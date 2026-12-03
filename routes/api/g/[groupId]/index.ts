import { defineHandler } from "void";
import { requireOwner } from "../../../../src/server/access";
import { deleteGroup } from "../../../../src/server/groups";

/**
 * グループを消す(F-2.8)。オーナーだけ。アプリの表の行も group_id で消す(設計 §5.4)。
 * Better Auth の /organization/delete はブラウザに開けていない。
 */
export const DELETE = defineHandler(async (c) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireOwner(c, groupId);
  await deleteGroup(groupId);
  return { ok: true as const };
});
