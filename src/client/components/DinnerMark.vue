<script setup lang="ts">
import { useShared } from "@void/vue";

// 料理・食材の行き先に添える印。家族が夕飯を聞いていて、自分がまだ答えていないときに出す(docs/specs/dinner.md)。
const shared = useShared();
</script>

<template>
  <span v-if="shared.dinnerWaiting" class="size-3 rounded-full bg-turquoise">
    <span class="sr-only">夕飯の返事を待っています</span>
  </span>
</template>
