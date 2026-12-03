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
 * 入力を終えたら、キーボードを出すときに iOS が動かしたスクロールを、入力を始めたときの位置へ戻す。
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
   * 入力しておらず、キーボードが閉じきるのを待ってもいないときにだけ測り直す。閉じきる前にまた入力を始めると、
   * そのときの高さはまだ縮んでいて、基準にするとキーボードが出たと分からなくなる。
   */
  let fullHeight = viewport.height;
  let inputting = false;
  /** 入力を始めたときのスクロール位置。入力中に指でスクロールしたら undefined にし、戻さない。 */
  let scrollBeforeInput: number | undefined;
  /** 入力を終えた後、キーボードが閉じきったら戻す位置。 */
  let pendingRestore: { y: number; until: number } | undefined;
  let touchStartY = 0;
  const apply = (next: number) => {
    inset = next;
    root.style.setProperty("--keyboard-inset", `${next}px`);
  };
  const sync = () => {
    const composer = document.querySelector<HTMLElement>("[data-composer]:focus-within");
    if (!composer) {
      if (inputting && scrollBeforeInput !== undefined) {
        pendingRestore = { y: scrollBeforeInput, until: Date.now() + RESTORE_WAIT_MS };
      }
      inputting = false;
      scrollBeforeInput = undefined;
      root.removeAttribute("data-keyboard-open");
      apply(0);
      restoreScrollOnceKeyboardCloses();
      if (!pendingRestore) {
        fullHeight = viewport.height;
      }
      return;
    }
    if (!inputting) {
      inputting = true;
      // 戻す前にまた入力を始めたら、iOS が動かした後の位置ではなく、初めに覚えた位置を引き継ぐ。
      scrollBeforeInput =
        pendingRestore && Date.now() <= pendingRestore.until ? pendingRestore.y : window.scrollY;
      pendingRestore = undefined;
    }
    if (!isKeyboardOpen(fullHeight, viewport.height)) {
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
  // キーボードを出すと、iOS は入力欄が見えるようにページをスクロールし、閉じても戻さない。
  // 入力を始めたときの位置へ、キーボードが閉じきってから戻す。閉じる途中で戻すと、iOS がまた動かす。
  const restoreScrollOnceKeyboardCloses = () => {
    if (!pendingRestore) {
      return;
    }
    if (Date.now() > pendingRestore.until) {
      pendingRestore = undefined;
      return;
    }
    if (isKeyboardOpen(fullHeight, viewport.height)) {
      return;
    }
    window.scrollTo({ top: pendingRestore.y, behavior: "instant" });
    pendingRestore = undefined;
  };
  // 入力中に指でスクロールしたら、そこが見たい所なので、終えても戻さない。外をタップしたときの指の揺れは数えない。
  const rememberTouchStart = (event: TouchEvent) => {
    touchStartY = event.touches[0]?.clientY ?? 0;
  };
  const forgetScrollOnTouchMove = (event: TouchEvent) => {
    const y = event.touches[0]?.clientY ?? touchStartY;
    if (inputting && Math.abs(y - touchStartY) > TAP_SLOP) {
      scrollBeforeInput = undefined;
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
  document.addEventListener("touchstart", rememberTouchStart, { passive: true });
  document.addEventListener("touchmove", forgetScrollOnTouchMove, { passive: true });
  return () => {
    viewport.removeEventListener("resize", sync);
    viewport.removeEventListener("scroll", sync);
    window.removeEventListener("resize", sync);
    document.removeEventListener("focusin", sync);
    document.removeEventListener("focusout", syncAfterFocusMoves);
    document.removeEventListener("touchstart", rememberTouchStart);
    document.removeEventListener("touchmove", forgetScrollOnTouchMove);
    root.removeAttribute("data-keyboard-open");
    root.style.removeProperty("--keyboard-inset");
  };
}

/** Safari の下のツールバーが畳まれる・開く程度の差では、キーボードが出たとみなさない。 */
const KEYBOARD_MIN_HEIGHT = 120;

/** 入力を終えてから、キーボードが閉じきるのを待つ長さ。過ぎたら戻さない。 */
const RESTORE_WAIT_MS = 1000;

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
