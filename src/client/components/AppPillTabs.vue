<script setup lang="ts" generic="Id extends string">
import { nextTick } from "vue";

// デザインシステムの PillTabs。2〜3択の切り替え。選ばれているタブは ink の塗り、ほかは ink の枠だけ。
// 中身の側は id が `${tab.id}-panel` の要素に role="tabpanel" と aria-labelledby(`${tab.id}-tab`)を付ける。
const props = defineProps<{ tabs: ReadonlyArray<{ id: Id; label: string; count: number }> }>();
const selected = defineModel<Id>({ required: true });

/** ←→ で隣のタブへ移る(WAI-ARIA の Tabs)。 */
async function moveBy(delta: 1 | -1) {
  const index = props.tabs.findIndex((tab) => tab.id === selected.value);
  const next = props.tabs[(index + delta + props.tabs.length) % props.tabs.length];
  if (next) {
    selected.value = next.id;
    await nextTick();
    document.getElementById(`${next.id}-tab`)?.focus();
  }
}
</script>

<template>
  <div
    role="tablist"
    class="flex justify-center gap-2"
    @keydown.right.prevent="moveBy(1)"
    @keydown.left.prevent="moveBy(-1)"
  >
    <button
      v-for="tab in tabs"
      :id="`${tab.id}-tab`"
      :key="tab.id"
      type="button"
      role="tab"
      :aria-selected="tab.id === selected"
      :aria-controls="`${tab.id}-panel`"
      :tabindex="tab.id === selected ? 0 : -1"
      :class="tab.id === selected ? 'bg-ink text-ink-inverse' : 'text-ink'"
      class="inline-flex min-h-touch items-center gap-2 rounded-pill border-control border-ink px-6 text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="selected = tab.id"
    >
      {{ tab.label }}
      <span class="font-display font-semibold">{{ tab.count }}</span>
    </button>
  </div>
</template>
