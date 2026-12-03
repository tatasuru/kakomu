import { routeUrl } from "void/routes";
import type { RouteUrl } from "void/routes";

type NavDestination = {
  key: "list" | "dish" | "log";
  en: string;
  ja: string;
  /** prefix なら、下の階層でも選ばれている見た目にする。aria-current は自分のページだけに付く。 */
  match: "exact" | "prefix";
  href: (groupId: string) => RouteUrl;
};

// グループの中の行き先。スマホのタブ(AppTabBar)と PC のサイドバー(AppSidebar)は、この表を上から並べる。
// いまどこにいるかは持たない。Void の Link が URL から決め、aria-current="page" と data-void-active を付ける。
export const NAV_DESTINATIONS: ReadonlyArray<NavDestination> = [
  {
    key: "list",
    en: "LIST",
    ja: "買い物リスト",
    match: "exact",
    href: (groupId) => routeUrl("/g/[groupId]", { params: { groupId } }),
  },
  {
    key: "dish",
    en: "DISH",
    ja: "料理から",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/dish", { params: { groupId } }),
  },
  {
    key: "log",
    en: "LOG",
    ja: "履歴",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/log", { params: { groupId } }),
  },
];
