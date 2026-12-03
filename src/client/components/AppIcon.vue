<script setup lang="ts">
import { ICON_PATHS } from "./icons";
import type { IconName } from "./icons";

const { size = 24 } = defineProps<{ name: IconName; size?: 16 | 20 | 24 }>();
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="ICON_PATHS[name]" />
  </svg>
</template>
