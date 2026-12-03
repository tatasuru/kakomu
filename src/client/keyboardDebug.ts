// 一時的な調べもの: ホーム画面から開いた iOS で、入力欄がキーボードの上のバーの裏に入る件。
// PWA のときだけ、画面の上に測った値を出す。原因が分かったら、このファイルごと消す。
let box: HTMLElement | undefined;

export function showKeyboardDebug(values: Record<string, number | string | boolean>): void {
  if (!matchMedia("(display-mode: standalone)").matches) {
    return;
  }
  if (!box) {
    box = document.createElement("pre");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText =
      "position:fixed;left:0;z-index:2147483647;margin:0;padding:4px 6px;" +
      "font:11px/1.3 ui-monospace,monospace;color:#0f0;background:rgb(0 0 0 / 0.75);pointer-events:none;";
    document.body.insertAdjacentElement("beforeend", box);
  }
  // キーボードが出ると、iOS は見えている範囲を下へずらす。画面の上端に置くと見えなくなるので、見えている範囲の上端に付いていく。
  box.style.top = `calc(env(safe-area-inset-top) + ${window.visualViewport?.offsetTop ?? 0}px)`;
  box.textContent = Object.entries(values)
    .map(([key, value]) => `${key}: ${typeof value === "number" ? Math.round(value) : value}`)
    .join("\n");
}
