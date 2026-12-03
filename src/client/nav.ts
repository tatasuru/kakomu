import { routeUrl } from "void/routes";
import type { RouteUrl } from "void/routes";

type NavBand = "pink" | "turquoise" | "sky";

type NavDestination = {
  key: "list" | "dish" | "log";
  en: string;
  ja: string;
  /** 行き先の画面の帯の色(mvp-design §3)。選ばれている行き先の点をこの色にする。 */
  band: NavBand;
  /** prefix なら、下の階層(/dish/result)でも選ばれている見た目にする。aria-current は自分のページだけに付く。 */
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
    band: "pink",
    match: "exact",
    href: (groupId) => routeUrl("/g/[groupId]", { params: { groupId } }),
  },
  {
    key: "dish",
    en: "DISH",
    ja: "料理から",
    band: "turquoise",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/dish", { params: { groupId } }),
  },
  {
    key: "log",
    en: "LOG",
    ja: "履歴",
    band: "sky",
    match: "prefix",
    href: (groupId) => routeUrl("/g/[groupId]/log", { params: { groupId } }),
  },
];

export const BAND_DOT_CLASS = {
  pink: "bg-pink",
  turquoise: "bg-turquoise",
  sky: "bg-sky",
} satisfies Record<NavBand, string>;
