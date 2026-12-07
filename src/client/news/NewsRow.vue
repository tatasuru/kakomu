<script setup lang="ts">
import { Link } from "@void/vue";
import type { Href } from "void/routes";
import type { NewsRequest } from "../../shared/news";
import AppIcon from "../components/AppIcon.vue";
import DangoAvatar from "../components/DangoAvatar.vue";
import NewsItemNames from "./NewsItemNames.vue";
import { newsStatus, newsTitle } from "./model";

// 進んでいる依頼と終わった依頼の1行。押すと依頼の画面へ移る。
defineProps<{ news: NewsRequest; href: Href }>();
</script>

<template>
  <li class="border-b border-line last:border-b-0">
    <Link
      :href="href"
      class="flex min-h-row items-center gap-3 py-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <DangoAvatar v-if="news.from.avatar" :avatar="news.from.avatar" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-item break-words"><NewsItemNames :news="news" /></span>
        <span class="text-body break-words">{{ newsTitle(news) }}</span>
        <span class="text-caption break-words text-ink-muted">{{ newsStatus(news) }}</span>
      </span>
      <AppIcon name="arrow-right" :size="16" />
    </Link>
  </li>
</template>
