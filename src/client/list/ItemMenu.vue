<script setup lang="ts">
import { onBeforeUnmount, useTemplateRef } from "vue";

// PC の品目の「…」のメニュー(screen-rules §9)。popover="auto" なので、Esc と外側のクリックで閉じる。
// 最上位の層に出るので、開いたボタンの位置から置き場所を決める。下に入らなければ上に出す。
// スクロールすると開いたボタンから離れるので、閉じる。
const emit = defineEmits<{ closed: [] }>();
const menu = useTemplateRef<HTMLElement>("menu");
let opener: HTMLElement | null = null;

function close() {
  menu.value?.hidePopover();
}

function place(el: HTMLElement, anchor: HTMLElement) {
  const rect = anchor.getBoundingClientRect();
  const below = rect.bottom + el.offsetHeight <= window.innerHeight;
  el.style.top = `${below ? rect.bottom : Math.max(rect.top - el.offsetHeight, 0)}px`;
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
  el.querySelector<HTMLElement>("button, a")?.focus();
  window.addEventListener("scroll", close, { passive: true, once: true });
}

/** 閉じたら、開いたボタンへフォーカスを戻す(メニューの中を押して閉じたときは、押した先に任せる)。 */
function onToggle(event: ToggleEvent) {
  if (event.newState === "open") {
    return;
  }
  window.removeEventListener("scroll", close);
  if (!document.activeElement || document.activeElement === document.body) {
    opener?.focus();
  }
  opener = null;
  emit("closed");
}

onBeforeUnmount(() => window.removeEventListener("scroll", close));

defineExpose({ open, close });
</script>

<template>
  <div
    ref="menu"
    popover="auto"
    class="fixed inset-auto m-0 w-80 rounded-card border-control border-ink bg-surface p-2 text-ink"
    @toggle="onToggle"
  >
    <slot />
  </div>
</template>
