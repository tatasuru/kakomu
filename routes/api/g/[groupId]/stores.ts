import { defineHandler } from "void";
import { requireMember } from "../../../../src/server/access";
import { SAVE_STORES_ERRORS, saveStores } from "../../../../src/server/stores";
import { saveStoresRequestSchema } from "../../../../src/shared/schemas";

/**
 * 売り場の名前・並び・表示・追加を保存する(F-5.1・F-5.2)。設計 §3 で「要・メンバー」なので、オーナーでなくても編集できる。
 * 返すのは保存した後の売り場の全部。
 */
export const PUT = defineHandler.withValidator({ body: saveStoresRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  await requireMember(c, groupId);
  const result = await saveStores(groupId, body.stores, Date.now());
  if (!result.ok) {
    const { status, message } = SAVE_STORES_ERRORS[result.reason];
    return c.json({ message }, status);
  }
  return { stores: result.stores };
});
