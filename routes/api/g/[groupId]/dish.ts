import { defineHandler } from "void";
import type { CloudContext } from "void";
import { requireMember } from "../../../../src/server/access";
import { startDish } from "../../../../src/server/ai/dish";
import { DISH_GROUP_MONTHLY_LIMIT } from "../../../../src/server/ai/usage";
import { listStores } from "../../../../src/server/stores";
import {
  DISH_CACHE_HEADER,
  DISH_FAILED_MESSAGE,
  dishLimitMessage,
  dishRequestSchema,
} from "../../../../src/shared/dish";

/**
 * 料理名と人数から、材料と調味料を出す(F-6.1・設計 §8.2)。返事は JSON の文字列を流す(画面は useObject で読む)。
 * 使い回せる結果があれば、流さずに一度に返す(設計 §8.3)。上限は 429、AI を使えないときは 503 で、どちらも文言を返す。
 */
export const POST = defineHandler.withValidator({ body: dishRequestSchema })(async (
  c,
  { body },
) => {
  const groupId = c.req.param("groupId") ?? "";
  const { user } = await requireMember(c, groupId);
  const stores = await listStores(groupId);
  const start = await startDish({
    groupId,
    userId: user.id,
    dishName: body.dishName,
    servings: body.servings,
    storeNames: stores.filter((store) => store.visible).map((store) => store.name),
    now: Date.now(),
  });
  switch (start.kind) {
    case "cached":
      return new Response(JSON.stringify(start.output), {
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          [DISH_CACHE_HEADER]: "hit",
        },
      });
    case "stream":
      keepRunning(c, start.done);
      return start.response;
    case "limit":
      return c.json({ message: dishLimitMessage(DISH_GROUP_MONTHLY_LIMIT) }, 429);
    case "unavailable":
      return c.json({ message: DISH_FAILED_MESSAGE }, 503);
  }
});

/**
 * 応答を返した後も、AI の返事を最後まで読む。接続が切れても結果を使い回せるようにし、回数を無駄にしないため。
 * エラーは startDish の onError が書き残すので、ここでは捨てる。
 */
function keepRunning(c: CloudContext, done: Promise<void>): void {
  const settled = done.catch(() => undefined);
  try {
    c.executionCtx.waitUntil(settled);
  } catch {
    // Workers の外(Node で動かす開発サーバー)には executionCtx が無い。そのときは応答の stream を読む間だけ動く。
  }
}
