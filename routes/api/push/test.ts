import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { sendToUser } from "../../../src/server/push";

/**
 * 試作の確かめ用。自分の端末すべてに試しの通知を送る。届くか・CPU の時間が足りるかを測るためのもので、
 * 依頼の機能を作るときに消す(docs/specs/web-push.md)。
 */
export const POST = defineHandler(async (c) => {
  const user = requireAuth(c);
  return sendToUser(user.id, {
    title: "KAKOMU",
    body: "試しの通知です。届いていれば成功です。",
    url: "/",
  });
});
