import { db, eq, and, inArray } from "void/db";
import { env } from "void/env";
import { logger } from "void/log";
import webpush from "web-push";
import { pushSubscriptionTable } from "../../db/schema";
import { isPushEndpoint } from "../shared/schemas";

/**
 * Web Push(試作。docs/specs/web-push.md)。送り方は Cloudflare の公式の例
 * (Agents の「Push notifications」)にならい、web-push を nodejs_compat の上で使う。
 */

type Vapid = { publicKey: string; privateKey: string; subject: string };

/** 3つの値がそろっていれば鍵を返す。無ければ通知の機能は出さない。 */
export function vapidKeys(): Vapid | undefined {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
    return undefined;
  }
  return { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT };
}

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/**
 * 端末の宛先を保存する。endpoint は端末(ブラウザ)ごとに一意なので、ほかの人の行があれば今の人に付け替える
 * (同じ端末でログインし直した場合。前の人に通知が届き続けないようにする)。
 */
export async function saveSubscription(
  userId: string,
  sub: PushSubscriptionInput,
  now: number,
): Promise<void> {
  await db
    .insert(pushSubscriptionTable)
    .values({
      id: crypto.randomUUID(),
      userId,
      endpoint: sub.endpoint,
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: pushSubscriptionTable.endpoint,
      set: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, createdAt: now },
    });
}

/** 自分の端末の宛先を消す。ほかの人の行は消さない。 */
export async function deleteSubscription(userId: string, endpoint: string): Promise<void> {
  await db
    .delete(pushSubscriptionTable)
    .where(
      and(eq(pushSubscriptionTable.userId, userId), eq(pushSubscriptionTable.endpoint, endpoint)),
    );
}

/** 通知の中身。Service Worker(public/sw.js)が読む。 */
export type PushPayload = { title: string; body: string; url: string };

export type SendResult = { sent: number; removed: number; failed: number };

/**
 * その人のすべての端末に送る。配達サーバーが 404・410 を返した宛先は、もう使えないので消す。
 * 中身は aes128gcm で暗号化され、配達サーバーからは読めない。
 */
export async function sendToUser(userId: string, payload: PushPayload): Promise<SendResult> {
  const vapid = vapidKeys();
  if (!vapid) {
    return { sent: 0, removed: 0, failed: 0 };
  }
  const subs = await db
    .select()
    .from(pushSubscriptionTable)
    .where(eq(pushSubscriptionTable.userId, userId));

  const body = JSON.stringify(payload);
  const gone: Array<string> = [];
  let sent = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (sub) => {
      // 保存のときに確かめているが、許可リストを狭めたときに古い行へ送らないよう、送る前にも見る。
      if (!isPushEndpoint(sub.endpoint)) {
        gone.push(sub.id);
        return;
      }
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          {
            vapidDetails: vapid,
            // 届けられないまま1日たったら捨てる。「これ買ってきて」は古くなると意味が無い。
            TTL: 60 * 60 * 24,
            timeout: 10_000,
          },
        );
        sent += 1;
      } catch (error) {
        const status = statusOf(error);
        if (status === 404 || status === 410) {
          gone.push(sub.id);
          return;
        }
        failed += 1;
        // 宛先の URL と本文はログに出さない。endpoint は端末を見分けられる値のため。
        logger.error("push: 送れなかった", {
          status,
          error:
            typeof error === "object" && error && "name" in error ? String(error.name) : "unknown",
        });
      }
    }),
  );
  if (gone.length > 0) {
    await db.delete(pushSubscriptionTable).where(inArray(pushSubscriptionTable.id, gone));
  }
  return { sent, removed: gone.length, failed };
}

/** web-push の WebPushError なら配達サーバーの HTTP の状態。それ以外(通信の失敗など)は 0。 */
function statusOf(error: unknown): number {
  if (typeof error === "object" && error && "statusCode" in error) {
    return typeof error.statusCode === "number" ? error.statusCode : 0;
  }
  return 0;
}
