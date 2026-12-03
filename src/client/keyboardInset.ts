/**
 * 見えている範囲(visual viewport)の下端が、画面の下端(layout viewport)からどれだけ上にあるかを、
 * CSS の変数 --keyboard-inset に入れ続ける。キーボードが出ている間は、ほぼキーボードの高さになる。
 * ホーム画面から開いた iOS では、キーボードを出したままスクロールすると、下に貼り付けた入力欄が
 * 画面の下端、つまりキーボードの裏へ下がる。この変数の分だけ上げて、キーボードの上に留める。
 * 止める関数を返す。
 */
export function trackKeyboardInset(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) {
    return () => {};
  }
  const root = document.documentElement;
  const sync = () => {
    const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    root.style.setProperty("--keyboard-inset", `${Math.round(inset)}px`);
  };
  sync();
  viewport.addEventListener("resize", sync);
  viewport.addEventListener("scroll", sync);
  return () => {
    viewport.removeEventListener("resize", sync);
    viewport.removeEventListener("scroll", sync);
    root.style.removeProperty("--keyboard-inset");
  };
}
