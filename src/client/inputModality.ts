/**
 * 最後の操作がタップ・クリックか、キーボードかを html の data-input に書く(screen-rules §9)。
 * iOS の Safari はボタンを押してもフォーカスを移さないので、シートを開いたときに showModal() が中のボタンへ
 * フォーカスを移すと、ブラウザはキーボードで来たときと同じく :focus-visible にして枠を出す。閉じて開いたボタンへ
 * 戻すときも同じ。タップのあとは app.css がボタンとリンクの枠を消し、キーを押したらまた出す。
 */
export function trackInputModality(): void {
  const root = document.documentElement;
  const listen = (type: "pointerdown" | "keydown", input: string) =>
    document.addEventListener(
      type,
      () => {
        root.dataset.input = input;
      },
      { capture: true },
    );
  listen("pointerdown", "pointer");
  listen("keydown", "keyboard");
}
