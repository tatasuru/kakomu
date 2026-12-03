import { onBeforeUnmount, ref } from "vue";
import type { Ref } from "vue";

/**
 * つまみで行を並べ替える(お店の編集)。ドラッグはつまみの pointerdown から始め、window で指を追う。
 * 行を動かすと Vue が要素を付け直し、要素に付けたポインターのキャプチャが外れるため。
 * つまみは touch-action: none で、スクロールにしない。
 *
 * @param list 行(`li`)を直下に持つ一覧
 * @param indexOf ドラッグしている行の、いまの位置
 * @param move 行を from から to へ移す
 */
export function useDragReorder(
  list: Readonly<Ref<HTMLElement | null>>,
  indexOf: (key: string) => number,
  move: (from: number, to: number) => void,
) {
  const draggingKey = ref<string | null>(null);

  function startDrag(event: PointerEvent, key: string) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    draggingKey.value = key;
    window.addEventListener("pointermove", dragTo);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  }

  /** 指より上に中心がある、ほかの行の数が、ドラッグしている行の行き先になる。 */
  function dragTo(event: PointerEvent) {
    const from = draggingKey.value === null ? -1 : indexOf(draggingKey.value);
    if (from < 0 || !list.value) {
      return;
    }
    const items = Array.from(list.value.querySelectorAll<HTMLElement>(":scope > li"));
    const to = items.filter((item, index) => {
      const { top, height } = item.getBoundingClientRect();
      return index !== from && top + height / 2 < event.clientY;
    }).length;
    if (to !== from) {
      move(from, to);
    }
  }

  function endDrag() {
    draggingKey.value = null;
    window.removeEventListener("pointermove", dragTo);
    window.removeEventListener("pointerup", endDrag);
    window.removeEventListener("pointercancel", endDrag);
  }

  onBeforeUnmount(endDrag);

  return { draggingKey, startDrag };
}
