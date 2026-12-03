/**
 * 入力中の入力欄(data-composer)の下端を、見えている範囲(visual viewport)の下端、つまりキーボードの上端に合わせる。
 * 上げる量を CSS の変数 --keyboard-inset に入れ続ける(app.css)。
 * ホーム画面から開いた iOS では、キーボードを出したままスクロールすると、下に貼り付けた入力欄が
 * 画面の下端、つまりキーボードの裏へ下がる。
 * 量は「画面の下端と見えている範囲の下端の差」から決め打ちしない。iOS の Safari では、2回目に入力を始めたときなど、
 * 入力欄がすでに見えている範囲の下端にあるのに差がキーボードの高さほど残り、決め打ちするとヘッダーより上まで上がる。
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
  const apply = (next: number) => {
    inset = next;
    root.style.setProperty("--keyboard-inset", `${next}px`);
  };
  const sync = () => {
    const composer = document.querySelector<HTMLElement>("[data-composer]:focus-within");
    if (!composer) {
      apply(0);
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
  // フォーカスが入った直後は、まだ入力中の見た目(app.css)になっていないので、描いた後にも測る。
  const syncSoon = () => {
    sync();
    requestAnimationFrame(sync);
  };
  apply(0);
  viewport.addEventListener("resize", sync);
  viewport.addEventListener("scroll", sync);
  window.addEventListener("resize", sync);
  document.addEventListener("focusin", syncSoon);
  document.addEventListener("focusout", syncSoon);
  return () => {
    viewport.removeEventListener("resize", sync);
    viewport.removeEventListener("scroll", sync);
    window.removeEventListener("resize", sync);
    document.removeEventListener("focusin", syncSoon);
    document.removeEventListener("focusout", syncSoon);
    root.style.removeProperty("--keyboard-inset");
  };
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
