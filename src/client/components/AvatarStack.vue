<script setup lang="ts">
import { computed } from "vue";
import type { Avatar } from "../../shared/avatars";
import DangoAvatar from "./DangoAvatar.vue";

const props = withDefaults(defineProps<{ avatars: ReadonlyArray<Avatar>; size?: number }>(), {
  size: 24,
});

// 並べるのは4人まで。それより多ければ、4つ目の代わりに残りの数を出す。
const MAX_SHOWN = 4;
const overflow = computed(() =>
  props.avatars.length > MAX_SHOWN ? props.avatars.length - (MAX_SHOWN - 1) : 0,
);
const shown = computed(() =>
  overflow.value ? props.avatars.slice(0, MAX_SHOWN - 1) : props.avatars,
);
// 隣と 1/3 ずつ重ねる。黒い縁があるので、重ねても1人ずつ見分けられる。
const overlap = computed(() => `-${Math.round(props.size / 3)}px`);
</script>

<!-- メンバーの顔ぶれ。人数は呼ぶ側が文字でも出すので、読み上げには出さない。 -->
<template>
  <span aria-hidden="true" class="inline-flex shrink-0 items-center">
    <DangoAvatar
      v-for="(avatar, index) in shown"
      :key="index"
      :avatar="avatar"
      :size="size"
      :style="index > 0 ? { marginLeft: overlap } : undefined"
    />
    <span
      v-if="overflow"
      :style="{ width: `${size}px`, height: `${size}px`, marginLeft: overlap }"
      class="inline-flex shrink-0 items-center justify-center rounded-full border-control border-ink bg-ink font-display text-caption font-semibold text-ink-inverse"
    >
      +{{ overflow }}
    </span>
  </span>
</template>
