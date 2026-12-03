import { computed, shallowRef, watch } from "vue";
import type { Ref } from "vue";

/**
 * 「…」で開いている品目。品目が無くなっても、メニューとシートが閉じ終わるまで最後の品目を返す。
 * 先に中身が消えると、空の枠だけが閉じる動きをする。開いている間に品目が無くなったら(自分で消した・
 * ほかの人が消した)、onGone を呼んで閉じてもらう。
 */
export function useLingeringItem<T extends { id: string }>(
  items: Readonly<Ref<ReadonlyArray<T>>>,
  id: Ref<string | null>,
  onGone: () => void,
) {
  const live = computed(() => items.value.find((item) => item.id === id.value));
  const last = shallowRef<T>();
  watch(live, (item) => {
    if (item) {
      last.value = item;
    } else if (id.value) {
      onGone();
    }
  });
  return computed(() => live.value ?? (id.value ? last.value : undefined));
}

/**
 * TransitionGroup の before-leave に渡す。消えていく行は、薄くなる間も押せず、フォーカスも受けないようにする。
 * 品目を移すと、同じ品目の行が移る前(消えていく)と移った先の2つになる。inert で、フォーカスを戻す先を見分ける。
 */
export function retire(el: Element) {
  el.setAttribute("inert", "");
}

/**
 * 売り場のまとまりの before-leave に渡す。retire したうえで、消えていく要素を、流れから外す前の位置と幅のまま置く。
 * PC は売り場が列に並ぶので、外しただけでは左上に寄って幅いっぱいに広がり、薄くなる間だけ形が変わって見える。
 */
export function keepBox(el: Element) {
  retire(el);
  const parent = el.parentElement?.getBoundingClientRect();
  if (!parent) {
    return;
  }
  const box = el.getBoundingClientRect();
  // 並び順で付けた z-index などを消さないよう、今の style に書き足す。
  el.setAttribute(
    "style",
    `${el.getAttribute("style") ?? ""};top:${box.top - parent.top}px;left:${box.left - parent.left}px;width:${box.width}px`,
  );
}
