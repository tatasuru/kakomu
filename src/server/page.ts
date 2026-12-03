import { HTTPException } from "hono/http-exception";
import { defineHandler, defineMiddleware } from "void";
import type { CloudContext } from "void";
import { getSession, getUser, requireAuth } from "void/auth";
import type { AuthUser } from "void/auth";
import { routeUrl } from "void/routes";
import { loginPath, safeRedirect } from "../shared/redirect";
import { requireMember } from "./access";
import { countMyGroups, homeGroupId, MAX_GROUPS_PER_USER } from "./groups";

/**
 * ページの応答に付ける見出し。ほかのサイトの中に画面を埋め込ませない(mvp-design §10.1)。
 * `middleware/` や `routing.headers` で付けると、Void が静的ファイルもすべて Worker に通すようになるので、
 * ページの loader ごとに付ける。付け忘れは page.test.ts が捕まえる。
 */
export const pageHeaders = defineMiddleware(async (c, next) => {
  c.header("Content-Security-Policy", "frame-ancestors 'none'");
  await next();
});

/**
 * `/g/:groupId` の下のページの loader。Void のレイアウトは loader を持てないので、ページごとにこれを使う。
 * メンバーでなければ 404(設計 §3)。どのページがこれを使っているかは page.test.ts が確かめる。
 */
export const groupPageLoader = defineHandler(pageHeaders, async (c) => {
  requirePageUser(c);
  await requireMember(c, c.req.param("groupId") ?? "");
  return {};
});

/** `/` の loader。最後に開いたグループへ送る。グループが0なら、グループをつくる画面へ送る(設計 §3)。 */
export const homePageLoader = defineHandler(pageHeaders, async (c) => {
  const user = requirePageUser(c);
  const groupId = await homeGroupId(user.id, getSession()?.session.activeOrganizationId);
  const to = groupId ? routeUrl("/g/[groupId]", { params: { groupId } }) : routeUrl("/groups/new");
  throw new HTTPException(302, { res: c.redirect(to) });
});

/** グループをつくる画面の loader。上限までの残りを出すため、入っているグループの数を返す。 */
export const newGroupPageLoader = defineHandler(pageHeaders, async (c) => {
  const user = requirePageUser(c);
  return { groupCount: await countMyGroups(user.id), maxGroups: MAX_GROUPS_PER_USER };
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
