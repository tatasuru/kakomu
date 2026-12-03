<script setup lang="ts">
import { onBeforeUnmount, useTemplateRef } from "vue";
import { DROPDOWN_GAP_PX, DROPDOWN_MOTION_CLASS } from "../dropdownStyles";
import { focusInitial, focusLost } from "../focus";

// PC の品目の「…」のメニュー(screen-rules §9)。popover="auto" なので、Esc と外側のクリックで閉じる。
// 最上位の層に出るので、開いたボタンの位置から置き場所を決める。ボタンの下に右端をそろえて出し、入らなければ上に出す。
// 高さには上限があり、超えた分はメニューの中でスクロールする。動きはサイドバーのグループの一覧と同じ。
// スクロールすると開いたボタンから離れるので、閉じる。
const props = defineProps<{
  /** 閉じたあとにフォーカスを戻す先。無ければ開いたボタン(AppBottomSheet の returnFocus と同じ)。 */
  returnFocus?: () => HTMLElement | null;
}>();
const emit = defineEmits<{ closed: [] }>();
const menu = useTemplateRef<HTMLElement>("menu");
let opener: HTMLElement | null = null;

function close() {
  menu.value?.hidePopover();
}

function place(el: HTMLElement, anchor: HTMLElement) {
  const rect = anchor.getBoundingClientRect();
  const height = el.offsetHeight + DROPDOWN_GAP_PX;
  const below = rect.bottom + height <= window.innerHeight;
  el.style.top = `${below ? rect.bottom + DROPDOWN_GAP_PX : Math.max(rect.top - height, DROPDOWN_GAP_PX)}px`;
  el.style.left = `${Math.max(rect.right - el.offsetWidth, 0)}px`;
}

function open(anchor: HTMLElement) {
  const el = menu.value;
  if (!el) {
    return;
  }
  opener = anchor;
  el.showPopover();
  place(el, anchor);
  focusInitial(el);
  window.addEventListener("scroll", close, { passive: true, once: true });
}

/**
 * 閉じたら、開いたボタンへフォーカスを戻す。外側のボタンを押して閉じたときは、押した先に任せる。
 * 外側の何も無い所を押すと body に落ち、消した品目の「…」へ戻ると消えていく行に残るので、そのときだけ戻し直す。
 */
function onToggle(event: ToggleEvent) {
  if (event.newState === "open") {
    return;
  }
  window.removeEventListener("scroll", close);
  const el = menu.value;
  if (el && focusLost(el)) {
    (props.returnFocus?.() ?? opener)?.focus();
  }
  opener = null;
  // 閉じる動きが終わってから知らせる。すぐ知らせると、呼ぶ側が中身を消し、空の箱だけが動いて見える。
  // 待つ間にまた開いたら、知らせない(新しく開いた品目の中身を消さないため)。
  void Promise.allSettled(el?.getAnimations().map((animation) => animation.finished) ?? []).then(
    () => {
      if (!el?.matches(":popover-open")) {
        emit("closed");
      }
    },
  );
}

onBeforeUnmount(() => window.removeEventListener("scroll", close));

defineExpose({ open, close });
</script>

<template>
  <div
    ref="menu"
    popover="auto"
    :class="DROPDOWN_MOTION_CLASS"
    class="fixed inset-auto m-0 max-h-[min(26rem,calc(100dvh-4rem))] w-80 overflow-y-auto overscroll-contain rounded-card border-control border-ink bg-surface p-2 text-ink"
    @toggle="onToggle"
  >
    <slot />
  </div>
</template>
