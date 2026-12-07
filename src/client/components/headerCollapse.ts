// 帯(AppHeader)をスクロールの量に合わせて縮める。0 から縮む量(collapsedShift の -band)までスクロールする間に、
// 広がった帯から縮んだ帯へ動く。帯の地はスクロールと 1:1 で上がるので、縮んだ帯の下に空きはできない。
// 動かすのは CSS の scroll-driven animations(app.css)。知らないブラウザでは JS がこの値を --collapse-p に書く。

// slot(説明文や右の操作)を消し切るスクロールの量。帯の下の余白(pb-8)と同じで、帯の下端が slot の下に届く所。
// app.css の [data-collapse="slot"] と同じ値。
export const SLOT_FADE = 32;

/**
 * 縮めてよいページか。縮み切るには縮む量(range)だけスクロールできる必要がある。足りない短いページ(PC のお店など)で
 * 縮めると、帯は途中まで縮んだまま止まり、戻るボタンと見出しの間も半端になるので、広がったまま動かさない。
 */
export function canCollapse(scrollable: number, range: number): boolean {
  return range > 0 && scrollable >= range;
}

/**
 * ページの下に足す余白(px)。少しはスクロールできるが縮む量に届かないページ(SP のグループをつくる など)では、
 * 足りない分を足して縮み切れるようにする。スクロールしない(画面に収まる)ページには足さず、帯は広がったまま。
 * scrollable は余白を足す前の量を渡す。
 */
export function collapseTail(scrollable: number, range: number): number {
  return scrollable > 0 && scrollable < range ? Math.ceil(range - scrollable) : 0;
}

/** 縮み具合。0 は広がった帯、1 は縮んだ帯。 */
export function collapseProgress(scrollY: number, range: number): number {
  if (range <= 0) {
    return 0;
  }
  return Math.min(Math.max(scrollY / range, 0), 1);
}

// 英字の見出しは band-title(64px)から compact-title(28px)へ、transform の scale で縮める。
export const COMPACT_SCALE = 28 / 64;
// 縮んだ帯の上下の余白と、戻るボタンと見出しの間(space-3)。
const SPACE_3 = 12;

// 帯の左右の余白(px-4)。
const SPACE_4 = 16;

/**
 * 縮んだ帯で、和文の見出しに使える幅(px)。x は見出しの横の移動(collapsedShift の x)、trailing は右端のアバターのボタンか、
 * だんごのマークの幅。どちらも出さない画面(グループの外の PC)では 0 を渡す。
 */
export function compactTitleWidth(width: number, x: number, trailing: number): number {
  return Math.max(width - SPACE_4 * 2 - x - (trailing > 0 ? trailing + SPACE_3 : 0), 0);
}

type Box = { top: number; height: number };

/**
 * 広がった帯の中の位置(px)。帯の上端からの offsetTop と offsetHeight。transform の影響を受けない値を渡す。
 * title の height だけは、縮んだ帯に出す1行の高さ(広がった帯で折り返していても、縮んだ帯は1行にする)。
 */
export type HeaderLayout = {
  height: number;
  bandTitle: Box;
  title: Box;
  back: Box | null;
  avatar: Box | null;
};

/**
 * 縮んだときに、それぞれを縦にどれだけ動かすか(px)。端末のセーフエリアの高さは JS で読めないので、
 * 呼ぶ側が CSS で env(safe-area-inset-top) を足す。x は戻るボタンがあるときの見出しの横の移動。
 */
export function collapsedShift(layout: HeaderLayout) {
  const { bandTitle, title, back, avatar } = layout;
  const gap = title.top - (bandTitle.top + bandTitle.height);
  const titlesHeight = bandTitle.height * COMPACT_SCALE + gap + title.height;
  // 縮んだ帯で、見出しの2行の縦の中央(帯の上端から)。戻るボタンと、右端のアバターかだんごのマークをここにそろえる。
  const middle = SPACE_3 + titlesHeight / 2;
  const toMiddle = (box: Box | null) => (box ? middle - box.height / 2 - box.top : 0);
  return {
    x: back ? back.height + SPACE_3 : 0,
    bandTitle: SPACE_3 - bandTitle.top,
    title: SPACE_3 + bandTitle.height * COMPACT_SCALE + gap - title.top,
    back: toMiddle(back),
    avatar: toMiddle(avatar),
    middle,
    // 帯の地は高さを変えず、下端が見出しの下 space-3 に来るまで上へずらす。
    band: SPACE_3 + titlesHeight + SPACE_3 - layout.height,
  };
}
