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
 * 止める関数を返す。
 */
export function trackKeyboardInset(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) {
    return () => {};
  }
  const root = document.documentElement;
  let inset = 0;
  /** 入力を始めたときの、見えている範囲の高さ。キーボードが出たかは、ここからどれだけ縮んだかで見る。 */
  let heightBeforeKeyboard: number | undefined;
  const apply = (next: number) => {
    inset = next;
    root.style.setProperty("--keyboard-inset", `${next}px`);
  };
  const sync = () => {
    const composer = document.querySelector<HTMLElement>("[data-composer]:focus-within");
    if (!composer) {
      heightBeforeKeyboard = undefined;
      root.removeAttribute("data-keyboard-open");
      apply(0);
      return;
    }
    heightBeforeKeyboard ??= viewport.height;
    if (!isKeyboardOpen(heightBeforeKeyboard, viewport.height)) {
      root.removeAttribute("data-keyboard-open");
      apply(0);
      return;
    }
    root.setAttribute("data-keyboard-open", "");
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
  // 枠の中で入力欄から「×N」へ移るときは、出る方が先に来る。移り終えてから見る。
  const syncAfterFocusMoves = () => requestAnimationFrame(sync);
  apply(0);
  viewport.addEventListener("resize", sync);
  viewport.addEventListener("scroll", sync);
  window.addEventListener("resize", sync);
  document.addEventListener("focusin", sync);
  document.addEventListener("focusout", syncAfterFocusMoves);
  return () => {
    viewport.removeEventListener("resize", sync);
    viewport.removeEventListener("scroll", sync);
    window.removeEventListener("resize", sync);
    document.removeEventListener("focusin", sync);
    document.removeEventListener("focusout", syncAfterFocusMoves);
    root.removeAttribute("data-keyboard-open");
    root.style.removeProperty("--keyboard-inset");
  };
}

/** Safari の下のツールバーが畳まれる・開く程度の差では、キーボードが出たとみなさない。 */
const KEYBOARD_MIN_HEIGHT = 120;

/** 入力を始めたときの見えている範囲の高さから、今の高さがキーボードほど縮んでいれば true。 */
export function isKeyboardOpen(heightBeforeKeyboard: number, height: number): boolean {
  return heightBeforeKeyboard - height >= KEYBOARD_MIN_HEIGHT;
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
