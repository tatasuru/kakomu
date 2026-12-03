import { HTTPException } from "hono/http-exception";
import { defineHandler } from "void";
import { requireAuth } from "void/auth";
import { routeUrl } from "void/routes";
import { formatInviteCode, parseInviteCode } from "../../src/shared/inviteCode";
import { loginPath } from "../../src/shared/redirect";

/**
 * 招待リンク(設計 §3・§4.4)。C2 の参加のタブを、コードを入れた状態で開く。
 * 未ログインなら、ログインしてからこの URL に戻す。C2 は `/groups/new` の1つの画面なので、そこへ送る。
 */
export const GET = defineHandler((c) => {
  requireAuth(c, { throwRedirect: loginPath(new URL(c.req.url).pathname) });
  const raw = c.req.param("code") ?? "";
  const parsed = parseInviteCode(raw);
  // 形の違うコードもそのまま入れて開き、送ったときに画面で断る。
  const code = parsed ? formatInviteCode(parsed) : raw.slice(0, 32);
  throw new HTTPException(302, {
    res: c.redirect(routeUrl("/groups/new", { query: { code } })),
  });
});
