import { showKeyboardDebug } from "./keyboardDebug";

/**
 * 入力中の入力欄(data-composer)を、キーボードが出てから、見えている範囲(visual viewport)の下端、
 * つまりキーボードの上端に合わせる。
 *
 * キーボードが出たら html に data-keyboard-open を付け、上げる量を CSS の変数 --keyboard-inset に入れ続ける(app.css)。
 * フォーカスが入っただけでは付けない。タップした瞬間に入力欄やタブが動くと、スクロールした後などに
 * iOS がフォーカスだけ入れてキーボードを出さないことがある。
 *
 * 量は「画面の下端と見えている範囲の下端の差」から決め打ちしない。iOS の Safari では、入力欄がすでに
 * 見えている範囲の下端にあるのに差がキーボードの高さほど残ることがあり、決め打ちするとヘッダーより上まで上がる。
 * 入力欄の今の位置を測り、見えている範囲の下端とのずれだけ量を直す。
 *
 * キーボードが閉じたら、キーボードを出すときに iOS が動かしたスクロールを、入力を始めたときの位置へ戻す。
 * フォーカスが外れたかでは見ない。キーボードの「閉じる」ボタンは、フォーカスを残したままキーボードだけを閉じる。
 * 止める関数を返す。
 */
export function trackKeyboardInset(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) {
    return () => {};
  }
  const root = document.documentElement;
  let inset = 0;
  /**
   * キーボードが出ていないときの、見えている範囲の高さ。キーボードが出たかは、ここからどれだけ縮んだかで見る。
   * Safari のツールバーが伸び縮みしても基準が縮まないよう、それまでの一番大きな値を取る。画面を回したら測り直す。
   */
  let fullHeight = viewport.height;
  let width = window.innerWidth;
  /** 入力欄のためにキーボードが出ている間 true。閉じきるまで続く(閉じる途中でフォーカスが外れても)。 */
  let typing = false;
  /** 最後に指が触れたときのスクロール位置。キーボードを出すタップの前の位置になる。 */
  let scrollAtTouch = window.scrollY;
  let touchStartY = 0;
  /** キーボードが閉じたら戻す位置。入力中に指でスクロールしたら undefined にし、戻さない。 */
  let scrollBeforeTyping: number | undefined;
  const apply = (next: number) => {
    inset = next;
    root.style.setProperty("--keyboard-inset", `${next}px`);
  };
  const sync = () => {
    syncInner();
    showKeyboardDebug({
      innerH: window.innerHeight,
      vvH: viewport.height,
      vvTop: viewport.offsetTop,
      fullH: fullHeight,
      scrollY: window.scrollY,
      inset,
      composerBottom:
        document.querySelector("[data-composer]")?.getBoundingClientRect().bottom ?? -1,
      vvBottom: viewport.offsetTop + viewport.height,
      typing,
      fixed: root.hasAttribute("data-keyboard-fixed"),
    });
  };
  const syncInner = () => {
    if (window.innerWidth !== width) {
      width = window.innerWidth;
      fullHeight = viewport.height;
    }
    fullHeight = Math.max(fullHeight, viewport.height);
    const keyboardOpen = isKeyboardOpen(fullHeight, viewport.height);
    const composer = document.querySelector<HTMLElement>("[data-composer]:focus-within");
    if (keyboardOpen && composer && !typing) {
      typing = true;
      settle();
      scrollBeforeTyping = scrollAtTouch;
    }
    if (!keyboardOpen && typing) {
      typing = false;
      // キーボードを出すと、iOS は入力欄が見えるようにページをスクロールし、閉じても戻さない。
      if (scrollBeforeTyping !== undefined) {
        window.scrollTo({ top: scrollBeforeTyping, behavior: "instant" });
      }
      scrollBeforeTyping = undefined;
    }
    if (!keyboardOpen || !composer) {
      root.removeAttribute("data-keyboard-open");
      root.removeAttribute("data-keyboard-fixed");
      apply(0);
      return;
    }
    root.setAttribute("data-keyboard-open", "");
    // ホーム画面から開いた iOS では、ページの途中でキーボードを出すと、貼り付き(sticky)の入力欄の測った位置と
    // 描かれる位置が食い違い、入力欄がキーボードの上のバーの裏に入る(ページの下の端では起きない)。
    // fixed で、見えている範囲の下端から入力欄の高さだけ上に置く。fixed の位置は見えている範囲の上端(offsetTop)と合う。
    if (matchMedia("(display-mode: standalone)").matches) {
      root.setAttribute("data-keyboard-fixed", "");
      root.style.setProperty("--composer-height", `${composer.offsetHeight}px`);
      root.style.setProperty(
        "--keyboard-top",
        `${viewport.offsetTop + viewport.height - composer.offsetHeight}px`,
      );
      return;
    }
    // 貼り付き(sticky)が効き始めるまでは量を変えても動かないので、数回まで測り直す。
    for (let i = 0; i < 3; i++) {
      const next = nextKeyboardInset(
        inset,
        composer.getBoundingClientRect().bottom,
        viewport.offsetTop + viewport.height,
      );
      if (next === inset) {
        return;
      }
      apply(next);
    }
  };
  // キーボードを出すタップ(とフォーカス)の時点では、iOS はまだスクロールしていない。その位置を覚えておく。
  const rememberScroll = () => {
    if (!typing) {
      scrollAtTouch = window.scrollY;
    }
  };
  // ホーム画面から開いた iOS では、キーボードとその上のバーが出きった後に、見えている範囲が変わったという知らせが
  // 来ないことがある。出始めの値で置いたままになり、入力欄がバーの裏に入る。出始めから少しの間、毎フレーム測り直す。
  let settleUntil = 0;
  let settleFrame = 0;
  const settle = () => {
    settleUntil = performance.now() + SETTLE_MS;
    if (settleFrame) {
      return;
    }
    const tick = () => {
      sync();
      settleFrame = performance.now() < settleUntil ? requestAnimationFrame(tick) : 0;
    };
    settleFrame = requestAnimationFrame(tick);
  };
  const onFocusIn = () => {
    rememberScroll();
    sync();
    settle();
  };
  // 入力中に指でスクロールしたら、そこが見たい所なので、閉じても戻さない。外をタップしたときの指の揺れは数えない。
  const onTouchStart = (event: TouchEvent) => {
    touchStartY = event.touches[0]?.clientY ?? 0;
    rememberScroll();
    // 「閉じる」ボタンで閉じた後に入力欄をタップし直すときは、フォーカスが残っていて focusin が来ない。
    const composer = document.querySelector("[data-composer]");
    if (composer && event.composedPath().includes(composer)) {
      settle();
    }
  };
  const onTouchMove = (event: TouchEvent) => {
    const y = event.touches[0]?.clientY ?? touchStartY;
    if (typing && Math.abs(y - touchStartY) > TAP_SLOP) {
      scrollBeforeTyping = undefined;
    }
  };
  // 枠の中で入力欄から「×N」へ移るときは、出る方が先に来る。移り終えてから見る。
  const syncAfterFocusMoves = () => requestAnimationFrame(sync);
  apply(0);
  viewport.addEventListener("resize", sync);
  viewport.addEventListener("scroll", sync);
  window.addEventListener("resize", sync);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", syncAfterFocusMoves);
  document.addEventListener("touchstart", onTouchStart, { passive: true });
  document.addEventListener("touchmove", onTouchMove, { passive: true });
  return () => {
    viewport.removeEventListener("resize", sync);
    viewport.removeEventListener("scroll", sync);
    window.removeEventListener("resize", sync);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", syncAfterFocusMoves);
    document.removeEventListener("touchstart", onTouchStart);
    document.removeEventListener("touchmove", onTouchMove);
    cancelAnimationFrame(settleFrame);
    root.removeAttribute("data-keyboard-open");
    root.removeAttribute("data-keyboard-fixed");
    root.style.removeProperty("--keyboard-inset");
    root.style.removeProperty("--keyboard-top");
    root.style.removeProperty("--composer-height");
  };
}

/** Safari の下のツールバーが畳まれる・開く程度の差では、キーボードが出たとみなさない。 */
const KEYBOARD_MIN_HEIGHT = 120;

/** キーボードを出し始めてから、毎フレーム測り直す長さ。キーボードとその上のバーが出きるまで。 */
const SETTLE_MS = 1000;

/** タップとみなす指の揺れの幅。これより動いたらスクロールとみなす。 */
const TAP_SLOP = 10;

/** キーボードが出ていないときの見えている範囲の高さから、今の高さがキーボードほど縮んでいれば true。 */
export function isKeyboardOpen(fullHeight: number, height: number): boolean {
  return fullHeight - height >= KEYBOARD_MIN_HEIGHT;
}

/**
 * 今の量で置いた入力欄の下端(composerBottom)と、見えている範囲の下端(visibleBottom)から、次の量を決める。
 * どちらも画面(layout viewport)の上端から測る。下がりすぎていれば上げ、上がりすぎていれば下げる。0 より下げない。
 */
export function nextKeyboardInset(
  current: number,
  composerBottom: number,
  visibleBottom: number,
): number {
  return Math.max(0, Math.round(current + composerBottom - visibleBottom));
}
