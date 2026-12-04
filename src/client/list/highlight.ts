import { nextTick, onBeforeUnmount, ref } from "vue";

const HIGHLIGHT_MS = 2000;

/**
 * 足した行と、AI が売り場を決めた行を、少しの間だけ地の色で示す。トーストが消えた後も、どこに入ったかを追えるように。
 * 行が画面の外(入力バーの裏を含む)なら、見える所まで送る。AI が売り場を決めた行は別の見出しの下へ動く。
 */
export function useHighlight() {
  const highlightedId = ref<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onBeforeUnmount(() => clearTimeout(timer));

  function highlight(itemId: string) {
    highlightedId.value = itemId;
    clearTimeout(timer);
    timer = setTimeout(() => (highlightedId.value = null), HIGHLIGHT_MS);
    void nextTick(() =>
      document.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`)?.scrollIntoView({
        block: "nearest",
        // SP は一度に送る。なめらかに送ると、端で画面が跳ねることがある。
        behavior: matchMedia("(width >= 64rem) and (prefers-reduced-motion: no-preference)").matches
          ? "smooth"
          : "auto",
      }),
    );
  }

  return { highlightedId, highlight };
}
