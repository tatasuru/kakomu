<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import AppIcon from "../components/AppIcon.vue";

/**
 * 買ったものをもう一度リストに足す丸いボタン(F-7.2・F-8.2)。押したらチェックにして、2秒で＋に戻す。
 * その間に押しても足さない。`add` が失敗(false)を返したら、すぐ＋に戻す。
 */
const props = defineProps<{ name: string; add: () => Promise<boolean> }>();

const ADDED_MS = 2000;
const added = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(timer));

function unmark() {
  clearTimeout(timer);
  added.value = false;
}

async function press() {
  if (added.value) {
    return;
  }
  added.value = true;
  timer = setTimeout(unmark, ADDED_MS);
  if (!(await props.add())) {
    unmark();
  }
}
</script>

<template>
  <button
    type="button"
    :aria-label="added ? `${name}をリストに追加しました` : `${name}をもう一度リストに追加`"
    :aria-disabled="added || undefined"
    :class="added ? 'cursor-default border-turquoise bg-turquoise' : 'border-ink bg-surface'"
    class="inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control text-ink transition-colors duration-250 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    @click="press"
  >
    <AppIcon :name="added ? 'check' : 'plus'" :size="20" />
  </button>
</template>
