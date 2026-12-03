// 帯(AppHeader)が縮む・戻るの判定と、縮んだときの位置。
// 少しスクロールしたら(48px)縮み、上端近く(8px 未満)まで戻すと広がる。デザインシステムの Header は 120px だが、
// スマホでは帯が画面の上の多くを取るので、早めに縮めて品目を見せる。
// 縮む所と戻る所を離して、境目でスクロールを止めても縮む・戻るを繰り返さないようにする。
const COLLAPSE_AT = 48;
const EXPAND_BELOW = 8;

export function nextCollapsed(collapsed: boolean, scrollY: number): boolean {
  return collapsed ? scrollY >= EXPAND_BELOW : scrollY >= COLLAPSE_AT;
}

/**
 * 縮めてよいページか。帯は縮んでも場所(広がった高さ)を取ったままなので、縮んだ帯の下に
 * 縮んだ分(shrink)の空きができる。ページがその分だけスクロールできれば、空きは中身で埋まる。
 * 足りない短いページ(PC の招待など)で縮めると、空きが残るので縮めない。
 */
export function canCollapse(scrollable: number, shrink: number): boolean {
  return scrollable >= shrink;
}

// 英字の見出しは band-title(64px)から compact-title(28px)へ、transform の scale で縮める。
export const COMPACT_SCALE = 28 / 64;
// 縮んだ帯の上下の余白と、戻るボタンと見出しの間(space-3)。
const SPACE_3 = 12;

type Box = { top: number; height: number };

/** 広がった帯の中の位置(px)。帯の上端からの offsetTop と offsetHeight。transform の影響を受けない値を渡す。 */
export type HeaderLayout = {
  height: number;
  bandTitle: Box;
  title: Box;
  back: Box | null;
};

/**
 * 縮んだときに、それぞれを縦にどれだけ動かすか(px)。端末のセーフエリアの高さは JS で読めないので、
 * 呼ぶ側が CSS で env(safe-area-inset-top) を足す。x は戻るボタンがあるときの見出しの横の移動。
 */
export function collapsedShift(layout: HeaderLayout) {
  const { bandTitle, title, back } = layout;
  const gap = title.top - (bandTitle.top + bandTitle.height);
  const titlesHeight = bandTitle.height * COMPACT_SCALE + gap + title.height;
  return {
    x: back ? back.height + SPACE_3 : 0,
    bandTitle: SPACE_3 - bandTitle.top,
    title: SPACE_3 + bandTitle.height * COMPACT_SCALE + gap - title.top,
    back: back ? SPACE_3 + (titlesHeight - back.height) / 2 - back.top : 0,
    // 縮んだ帯で、見出しの2行の縦の中央(帯の上端から)。右端のだんごのマークをここにそろえる。
    middle: SPACE_3 + titlesHeight / 2,
    // 帯の地は高さを変えず、下端が見出しの下 space-3 に来るまで上へずらす。
    band: SPACE_3 + titlesHeight + SPACE_3 - layout.height,
  };
}
