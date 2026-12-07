import { routeUrl } from "void/routes";
import type { RouteUrl } from "void/routes";

type NavDestination = {
  key: "dish" | "list" | "news" | "log";
  ja: string;
  /** prefix なら、下の階層でも選ばれている見た目にする。aria-current は自分のページだけに付く。 */
  match: "exact" | "prefix";
  href: (groupId: string) => RouteUrl;
};

// グループの中の行き先。スマホのタブ(AppTabBar)と PC のサイドバー(AppSidebar)は、この表を上から並べる。
// 順番は「決めて、買う」。開いたときの画面は、並びと関係なくリストのまま(src/server/page.ts の homePageLoader)。
// いまどこにいるかは持たない。Void の Link が URL から決め、aria-current="page" と data-void-active を付ける。
export const NAV_DESTINATIONS: ReadonlyArray<NavDestination> = [
  {
    key: "dish",
    ja: "料理・食材",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/dish", { params: { groupId } }),
  },
  {
    key: "list",
    ja: "リスト",
    match: "exact",
    href: (groupId) => routeUrl("/g/[groupId]", { params: { groupId } }),
  },
  {
    key: "news",
    ja: "おしらせ",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/news", { params: { groupId } }),
  },
  {
    key: "log",
    ja: "履歴",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/log", { params: { groupId } }),
  },
];
