// 下のタブ(AppTabBar)を、下へスクロールしたら隠し、上へスクロールしたら出す。
// 指の小さな揺れで出たり隠れたりしないよう、同じ向きに動いた量が THRESHOLD を超えたら切り替える。
// 上の端の近く(SHOW_NEAR_TOP 未満)と、下の端(SHOW_NEAR_BOTTOM 以内)では、いつも出しておく。
// 隠したタブも場所は取ったままなので、下の端で隠すと、タブの上に貼り付いたボタンの下に空きが残る。
const THRESHOLD = 12;
const SHOW_NEAR_TOP = 48;
const SHOW_NEAR_BOTTOM = 4;

export type TabBarScroll = {
  hidden: boolean;
  /** 向きが変わってから、または切り替えてからの最後の基準の位置。 */
  anchorY: number;
};

/** maxY はスクロールできる一番下の位置。 */
export function nextTabBarScroll(state: TabBarScroll, scrollY: number, maxY: number): TabBarScroll {
  if (scrollY < SHOW_NEAR_TOP || scrollY >= maxY - SHOW_NEAR_BOTTOM) {
    return { hidden: false, anchorY: scrollY };
  }
  const moved = scrollY - state.anchorY;
  // 隠しているときは上へ、出しているときは下へ、の向きだけ量を数える。逆へ動いたら基準をそこへ移す。
  const toward = state.hidden ? -moved : moved;
  if (toward <= 0) {
    return { hidden: state.hidden, anchorY: scrollY };
  }
  if (toward >= THRESHOLD) {
    return { hidden: !state.hidden, anchorY: scrollY };
  }
  return state;
}
