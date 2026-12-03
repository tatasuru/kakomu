import { HTTPException } from "hono/http-exception";
import { defineHandler, defineMiddleware } from "void";
import type { CloudContext } from "void";
import { getUser, requireAuth } from "void/auth";
import type { AuthUser } from "void/auth";
import { loginPath, safeRedirect } from "../shared/redirect";

/**
 * ページの応答に付ける見出し。ほかのサイトの中に画面を埋め込ませない(mvp-design §10.1)。
 * `middleware/` や `routing.headers` で付けると、Void が静的ファイルもすべて Worker に通すようになるので、
 * ページの loader ごとに付ける。付け忘れは page.test.ts が捕まえる。
 */
export const pageHeaders = defineMiddleware(async (c, next) => {
  c.header("Content-Security-Policy", "frame-ancestors 'none'");
  await next();
});

/** ログインの要るページの loader。グループのページは P1-2 でメンバーかの確認を足す。 */
export const authPageLoader = defineHandler(pageHeaders, (c) => {
  requirePageUser(c);
  return {};
});

/**
 * ログインの画面の loader。戻り先(`?redirect=`)を safeRedirect に通して返す。
 * もうログインしていれば、ログインの画面を出さずに戻り先へ送る。
 */
export const loginPageLoader = defineHandler(pageHeaders, (c) => {
  const redirect = safeRedirect(c.req.query("redirect"));
  if (getUser()) {
    // 戻り先は実行時の値なので、型付きのルートではなく URL で渡す。
    throw new HTTPException(302, { res: c.redirect(new URL(redirect, c.req.url)) });
  }
  return { redirect };
});

/** ログインしている人を返す。していなければ、今の URL を戻り先にしてログインの画面へ送る。 */
function requirePageUser(c: CloudContext): AuthUser {
  const url = new URL(c.req.url);
  return requireAuth(c, { throwRedirect: loginPath(url.pathname + url.search) });
}
