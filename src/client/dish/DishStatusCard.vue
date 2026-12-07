<script setup lang="ts">
import type { DishRequest } from "../../shared/dish";

// 料理名と、AI を待っている間の様子を出すカード。材料を調べる画面とレシピの画面で使う。slot は料理名の下の文。
defineProps<{ dish: DishRequest; labelEn: string; loading: boolean }>();
</script>

<template>
  <div class="flex flex-col gap-1 rounded-card bg-navy px-6 py-6 text-ink-inverse" role="status">
    <span class="flex items-center gap-3">
      <span class="text-label-en">{{ labelEn }}</span>
      <!-- 待っている間は、だんごの3つの玉が順に跳ねる。 -->
      <span v-if="loading" aria-hidden="true" class="flex items-end gap-1.5">
        <span class="dango-bounce size-2.5 rounded-full bg-pink" />
        <span class="dango-bounce size-2.5 rounded-full bg-ink-inverse [animation-delay:150ms]" />
        <span class="dango-bounce size-2.5 rounded-full bg-[#8fbf5a] [animation-delay:300ms]" />
      </span>
    </span>
    <p class="text-heading break-words">{{ dish.dishName }}・{{ dish.servings }}人分</p>
    <p class="text-body"><slot /></p>
  </div>
</template>

<style scoped>
@keyframes dango-bounce {
  0%,
  60%,
  100% {
    translate: 0 0;
  }
  30% {
    translate: 0 -6px;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .dango-bounce {
    animation: dango-bounce 1s ease-in-out infinite;
  }
}
</style>
