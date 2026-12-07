<script setup lang="ts">
import type { NewsRequest } from "../../shared/news";
import { newsItems } from "./model";

// 「牛乳・卵ほか2品」。「ほか2品」の途中では折り返さない。
defineProps<{ news: NewsRequest }>();
</script>

<template>
  <span
    >{{ newsItems(news).names
    }}<span class="whitespace-nowrap">{{ newsItems(news).rest }}</span></span
  >
</template>
