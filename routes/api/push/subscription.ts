import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { deleteSubscription, saveSubscription, vapidKeys } from "../../../src/server/push";
import { pushSubscriptionSchema, pushUnsubscribeSchema } from "../../../src/shared/schemas";

/** 画面が購読を作るのに要る公開鍵。鍵が置かれていなければ 404 にし、画面は通知の項目を出さない。 */
export const GET = defineHandler((c) => {
  requireAuth(c);
  const vapid = vapidKeys();
  if (!vapid) {
    return c.json({ message: "通知は使えません。" }, 404);
  }
  return { publicKey: vapid.publicKey };
});

/** この端末の宛先を保存する。 */
export const PUT = defineHandler.withValidator({ body: pushSubscriptionSchema })(async (
  c,
  { body },
) => {
  const user = requireAuth(c);
  await saveSubscription(user.id, body, Date.now());
  return { ok: true };
});

/** この端末の宛先を消す(通知をオフにしたとき)。 */
export const DELETE = defineHandler.withValidator({ body: pushUnsubscribeSchema })(async (
  c,
  { body },
) => {
  const user = requireAuth(c);
  await deleteSubscription(user.id, body.endpoint);
  return { ok: true };
});
