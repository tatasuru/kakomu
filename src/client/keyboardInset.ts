import { onBeforeUnmount, onMounted } from "vue";

/**
 * 画面のキーボードの高さを、<html> の CSS 変数 --keyboard-inset に入れる(キーボードが無ければ 0px)。
 * iOS はキーボードを出しても、レイアウトの画面(固定の要素の基準)を縮めず、上に重ねることがある。
 * そのとき下に固定した要素はキーボードに隠れるので、見えている範囲(visualViewport)の下端との差を測る。
 * 画面ごと縮むブラウザでは差が 0 になり、下に固定するだけで合う。
 */
export function useKeyboardInset(): void {
  const viewport = typeof window === "undefined" ? undefined : window.visualViewport;
  const update = () => {
    if (!viewport) {
      return;
    }
    const covered = document.documentElement.clientHeight - (viewport.height + viewport.offsetTop);
    document.documentElement.style.setProperty(
      "--keyboard-inset",
      `${Math.max(Math.round(covered), 0)}px`,
    );
  };
  onMounted(() => {
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    update();
  });
  onBeforeUnmount(() => {
    viewport?.removeEventListener("resize", update);
    viewport?.removeEventListener("scroll", update);
    document.documentElement.style.removeProperty("--keyboard-inset");
  });
}
