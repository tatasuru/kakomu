import { HTTPException } from "hono/http-exception";
import { defineHandler, defineMiddleware } from "void";
import type { CloudContext } from "void";
import { getSession, getUser, requireAuth } from "void/auth";
import type { AuthUser } from "void/auth";
import { routeUrl } from "void/routes";
import { z } from "zod";
import { toAvatar } from "../shared/avatars";
import { dishRequestSchema } from "../shared/dish";
import { MAX_GROUPS_PER_USER } from "../shared/myGroups";
import { loginPath, safeRedirect } from "../shared/redirect";
import { findMember } from "./access";
import { DISH_GROUP_MONTHLY_LIMIT, dishRemaining } from "./ai/usage";
import { tonight } from "./dinner";
import { recentDishes, recentPurchases } from "./dish";
import { countMyGroups, groupName, groupWithMembers, homeGroupId, myGroups } from "./groups";
import { currentInvite } from "./invites";
import { listItems, purchaseCounts } from "./items";
import { groupLiveEpoch } from "./live";
import { cookedDishes, purchaseLog } from "./log";
import { newsCount, newsRequests } from "./news";
import { findDish } from "./recipe";
import { listRequests } from "./requestList";
import { listStores } from "./stores";
import { timed, withServerTiming } from "./timing";

/**
 * ページの応答に付ける見出し。ほかのサイトの中に画面を埋め込ませない(mvp-design §10.1)。
 * `middleware/` や `routing.headers` で付けると、Void が静的ファイルもすべて Worker に通すようになるので、
 * ページの loader ごとに付ける。付け忘れは page.test.ts が捕まえる。
 */
export const pageHeaders = defineMiddleware(async (c, next) => {
  c.header("Content-Security-Policy", "frame-ancestors 'none'");
  // かかった時間を Server-Timing で返す。読み方は docs/guidelines/performance.md。
  // total はこの loader の入口から返すまで。ログインの確認(void/auth)は loader より前なので入らない。
  await withServerTiming(c, next);
  // 画面の中の遷移(Void の X-VoidPages の要求)の返事は、先読みして使い回せるようにする。
  // void/auth はログイン中の返事に no-store を付け、Void の router は no-store の返事を先読みのキャッシュに入れない。
  // private, no-cache なら void/auth はそのまま通し(Void の auth のドキュメント)、共有のキャッシュにも残らない。
  // HTML の文書の返事は no-store のままにして、ログアウトした後に戻るで前の人の画面が出ないようにする。
  if (c.req.header("x-voidpages") === "true" && c.req.method === "GET" && c.res.ok) {
    c.header("Cache-Control", "private, no-cache");
  }
});

/**
 * `/g/:groupId` の下のページの loader の共通の入口。Void のレイアウトは loader を持てないので、ページごとに呼ぶ。
 * メンバーでなければ `/` へ送る(設計 §3)。外された・グループが消えた人の画面は、次の操作で `/` に戻る。
 * グループが無いときも同じく `/` へ送るので、グループがあることはメンバーでない人に知られない。
 * レイアウトのグループの切り替え(F-2.7)が読む自分のグループの一覧と、おしらせのタブの数字も shared に入れる。
 */
async function loadGroupPage(c: CloudContext) {
  const user = requirePageUser(c);
  const groupId = c.req.param("groupId") ?? "";
  // D1 はクエリ1つごとに往復の時間が掛かる(Issue #43)。待つ回数を減らすため、並べて読む。
  const [member, groups, news] = await timed(
    c,
    "member",
    Promise.all([
      findMember(groupId, user.id),
      myGroups(user.id),
      newsCount(groupId, user.id, Date.now()),
    ]),
  );
  if (!member) {
    throw new HTTPException(302, { res: c.redirect(routeUrl("/")) });
  }
  c.set("shared", { ...c.get("shared"), myGroups: groups, newsCount: news });
  return { user, member, groupId };
}

/**
 * リスト(B1・D1)の loader。売り場(非表示も。品目を「その他」に出すのに要る)、品目(買うもの全部と今日の購入済み)、
 * 覚えた品目(追加した瞬間の行き先を画面で決めるため。設計 §6.5)、ほかのメンバーの変更を受けるトピックの liveEpoch(設計 §7.1)、
 * 依頼と頼める相手(docs/specs/web-push.md)を返す。
 */
export const listPageLoader = defineHandler(pageHeaders, async (c) => {
  // メンバーかを確かめるのと同時に、リストの中身も読み始める。メンバーでなければ読んだものは返さない。
  // ログインしていない人の要求では読まないよう、ログインだけは先に確かめる。
  const user = requirePageUser(c);
  const groupId = c.req.param("groupId") ?? "";
  const now = Date.now();
  // 通知から開いたときの依頼(`?request=`)。形が違えば無視する。
  const focusRequestId = z.uuid().safeParse(c.req.query("request")).data ?? null;
  const [, [stores, { items, memory }, purchases, liveEpoch, { requests, members }]] =
    await Promise.all([
      loadGroupPage(c),
      timed(
        c,
        "data",
        Promise.all([
          listStores(groupId),
          listItems(groupId, now),
          purchaseCounts(groupId, now),
          groupLiveEpoch(groupId),
          listRequests(groupId, user.id, focusRequestId),
        ]),
      ),
    ]);
  return {
    stores,
    items,
    memory,
    purchases,
    requests,
    members,
    focusRequestId,
    liveEpoch: liveEpoch ?? 0,
    // 読んだ時刻。先読みしたデータで画面を出したとき、その間の変更を取りこぼさないよう読み直すのに使う。
    loadedAt: now,
  };
});

/**
 * 料理から(B2・B3・D2)の loader。AI に渡す表示中の売り場(並べる順)、最近つくった料理(F-6.7)、
 * 最近買った品目(F-6.3)、今月の残りの回数(F-6.8)、今日の夕飯(docs/specs/dinner.md)を返す。
 * 履歴の「また作る」(F-7.3)から来たときは、`?dish=` と `?servings=` を料理名と人数のはじめの値として返す。
 * 形が合わなければ(手で書き換えたなど)、はじめの値は無しにする。
 */
export const dishPageLoader = defineHandler(pageHeaders, async (c) => {
  const { user, groupId } = await loadGroupPage(c);
  const now = Date.now();
  const [stores, dishes, purchases, remaining, dinner] = await timed(
    c,
    "data",
    Promise.all([
      listStores(groupId),
      recentDishes(groupId),
      recentPurchases(groupId, now),
      dishRemaining(groupId, user.id, now),
      tonight(groupId, now),
    ]),
  );
  return {
    stores: stores.filter((store) => store.visible).map(({ id, name }) => ({ id, name })),
    tonight: dinner,
    recentDishes: dishes,
    recentPurchases: purchases,
    quota: { remaining, limit: DISH_GROUP_MONTHLY_LIMIT },
    prefill:
      dishRequestSchema.safeParse({
        dishName: c.req.query("dish"),
        servings: Number(c.req.query("servings")),
      }).data ?? null,
  };
});

/** レシピ(docs/specs/dish-recipe.md)の loader。保存したものを読むだけで、AI は呼ばない(先読みでも動くため)。 */
export const recipePageLoader = defineHandler(pageHeaders, async (c) => {
  const { groupId } = await loadGroupPage(c);
  const dish = await findDish(groupId, c.req.param("dishId") ?? "");
  return {
    dish: dish && { dishName: dish.dishName, servings: dish.servings, recipe: dish.recipe },
  };
});

/**
 * 履歴(B4・D3)の loader。買ったものの新しい14日分と、作った料理の新しい20件(設計 §5.2)。`?tab=cooked` なら作った料理から開く。
 * listPageLoader と同じく、メンバーかの確かめと並べて読む。
 */
export const logPageLoader = defineHandler(pageHeaders, async (c) => {
  requirePageUser(c);
  const groupId = c.req.param("groupId") ?? "";
  const [, [bought, cooked]] = await Promise.all([
    loadGroupPage(c),
    timed(c, "data", Promise.all([purchaseLog(groupId, null), cookedDishes(groupId, null)])),
  ]);
  return { ...bought, ...cooked, openCooked: c.req.query("tab") === "cooked" };
});

/**
 * おしらせの一覧と、依頼1件の画面(docs/specs/news.md)の loader。1件の画面では、その依頼だけを読む。
 * 30日を過ぎて消えた依頼・形の違う id なら requests は空で、画面が「見つかりません」を出す。
 */
export const newsPageLoader = defineHandler(pageHeaders, async (c) => {
  const user = requirePageUser(c);
  const groupId = c.req.param("groupId") ?? "";
  const requestId = c.req.param("requestId");
  const now = Date.now();
  const [, [requests, liveEpoch]] = await Promise.all([
    loadGroupPage(c),
    timed(
      c,
      "data",
      Promise.all([newsRequests(groupId, user.id, now, requestId), groupLiveEpoch(groupId)]),
    ),
  ]);
  return { requests, liveEpoch: liveEpoch ?? 0, loadedAt: now };
});

/** 売り場の編集(C5・E5)の loader。グループの名前と、並べる順の売り場を返す。 */
export const storesPageLoader = defineHandler(pageHeaders, async (c) => {
  const { groupId } = await loadGroupPage(c);
  const [name, stores] = await timed(
    c,
    "data",
    Promise.all([groupName(groupId), listStores(groupId)]),
  );
  return { groupName: name, stores };
});

/** `/` の loader。最後に開いたグループへ送る。グループが0なら、グループをつくる画面へ送る(設計 §3)。 */
export const homePageLoader = defineHandler(pageHeaders, async (c) => {
  const user = requirePageUser(c);
  const groupId = await homeGroupId(user.id, getSession()?.session.activeOrganizationId);
  const to = groupId ? routeUrl("/g/[groupId]", { params: { groupId } }) : routeUrl("/groups/new");
  throw new HTTPException(302, { res: c.redirect(to) });
});

/**
 * グループをつくる・参加する画面(C2)の loader。上限までの残りを出すため、入っているグループの数を返す。
 * `?code=` があれば(招待リンク `/join/:code` から来たとき)、参加のタブをそのコードで開く。
 * 参加の表示名の初期値は user.name(設計 §4.4)。
 */
export const newGroupPageLoader = defineHandler(pageHeaders, async (c) => {
  const user = requirePageUser(c);
  return {
    groupCount: await countMyGroups(user.id),
    maxGroups: MAX_GROUPS_PER_USER,
    inviteCode: c.req.query("code")?.slice(0, 32) ?? null,
    userName: user.name,
  };
});

/**
 * 招待の画面(C3/E3)の loader。オーナーだけ(設計 §3)。今の招待コードを返し、無いか切れていれば出す。
 * メンバーでなければ、ほかのグループのページと同じく `/` へ送る。メンバーでオーナーでなければ 403。
 */
export const invitePageLoader = defineHandler(pageHeaders, async (c) => {
  const { user, member, groupId } = await loadGroupPage(c);
  if (member.role !== "owner") {
    throw new HTTPException(403);
  }
  const [invite, group] = await Promise.all([
    currentInvite(groupId, user.id, Date.now()),
    groupWithMembers(groupId),
  ]);
  return {
    groupName: group.name,
    members: group.members.map(({ userId, displayName, role, avatar }) => ({
      displayName,
      avatar,
      isOwner: role === "owner",
      isMe: userId === user.id,
    })),
    code: invite.code,
    expiresAt: invite.expiresAt,
    // 招待リンクは、いま開いているオリジンで作る(本番・pnpm dev のどちらでも同じ書き方にする)。
    origin: new URL(c.req.url).origin,
  };
});

/**
 * メンバーの画面(C4/E4)の loader。メンバーなら誰でも開ける。外す・引き継ぐ・削除はオーナーだけが画面に出る
 * (API でも requireOwner で確かめる)。メールアドレスは返さない(設計 §4.2)。
 */
export const membersPageLoader = defineHandler(pageHeaders, async (c) => {
  const { user, member, groupId } = await loadGroupPage(c);
  const [group, stores] = await Promise.all([groupWithMembers(groupId), listStores(groupId)]);
  return {
    groupName: group.name,
    // 売り場の編集(C5)への入り口に、表示している売り場の名前を出す(キャンバス C4)。
    storeNames: stores.filter((store) => store.visible).map((store) => store.name),
    isOwner: member.role === "owner",
    members: group.members.map(({ id, userId, displayName, role, createdAt, avatar }) => ({
      memberId: id,
      displayName,
      avatar,
      isOwner: role === "owner",
      isMe: userId === user.id,
      joinedAt: createdAt.getTime(),
    })),
  };
});

/** 自分の情報の画面の loader。このグループでの自分の表示名とアバターを返す。 */
export const mePageLoader = defineHandler(pageHeaders, async (c) => {
  const { member } = await loadGroupPage(c);
  return { displayName: member.displayName, avatar: toAvatar(member.avatar) };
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
