<script setup lang="ts">
import { useShared } from "@void/vue";

// おしらせの行き先に添える、返事を待たれている依頼の数(docs/specs/news.md)。0件なら出さない。
const shared = useShared();
</script>

<template>
  <span
    v-if="shared.newsCount"
    class="inline-flex h-6 min-w-6 items-center justify-center rounded-pill bg-turquoise px-2 text-label-en text-ink"
  >
    <span class="sr-only">返事を待っている依頼</span>{{ shared.newsCount
    }}<span class="sr-only">件</span>
  </span>
</template>
