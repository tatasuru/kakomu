/**
 * シートとメニューを開いたときにフォーカスを置く先(screen-rules §9)。<dialog> の showModal() と同じ選び方をする。
 * autofocus の付いた操作があればそれ(確かめのシートの「キャンセル」)、無ければ最初の押せる操作。
 */
export function focusInitial(container: HTMLElement): void {
  (
    container.querySelector<HTMLElement>("[autofocus]") ??
    container.querySelector<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled)")
  )?.focus();
}

/**
 * 閉じたシートやメニューから、フォーカスが行き場を失ったか。戻す先(開いたボタン)が無くなっていると起きる。
 * body に落ちたとき(Safari はボタンを押してもフォーカスを移さない)、閉じた中に残ったとき(戻す先が
 * 消えていく行の中で inert なので、ブラウザが戻せなかった)、消えていく要素(inert)に戻ったとき。
 */
export function focusLost(closed: Element): boolean {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    closed.contains(active) ||
    active.closest("[inert]") !== null
  );
}
