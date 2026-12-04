<script setup lang="ts">
// デザインシステムの Starburst(件数や、一番押してほしい操作の強調)。1画面に1つまで。
// 形はデザインシステムの preview の多角形(80×80 の中の 32 の頂点)。色は置く側が fill-* で決め、中身は slot に入れる。
withDefaults(defineProps<{ size?: number }>(), { size: 80 });

const POINTS =
  "40,0 46.4,7.6 55.3,3 58.3,12.6 68.3,11.7 67.4,21.7 77,24.7 72.4,33.6 80,40 72.4,46.4 77,55.3 67.4,58.3 68.3,68.3 58.3,67.4 55.3,77 46.4,72.4 40,80 33.6,72.4 24.7,77 21.7,67.4 11.7,68.3 12.6,58.3 3,55.3 7.6,46.4 0,40 7.6,33.6 3,24.7 12.6,21.7 11.7,11.7 21.7,12.6 24.7,3 33.6,7.6";
</script>

<template>
  <span class="relative inline-flex shrink-0" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg
      :width="size"
      :height="size"
      viewBox="0 0 80 80"
      aria-hidden="true"
      class="absolute inset-0 fill-current"
    >
      <polygon :points="POINTS" />
    </svg>
    <span class="absolute inset-0 flex flex-col items-center justify-center">
      <slot />
    </span>
  </span>
</template>
