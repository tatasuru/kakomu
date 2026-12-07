<script setup lang="ts">
import { Link } from "@void/vue";
import type { Href } from "void/routes";
import type { NewsRequest } from "../../shared/news";
import { jstTime } from "../../shared/time";
import AppButton from "../components/AppButton.vue";
import DangoAvatar from "../components/DangoAvatar.vue";
import NewsItemNames from "./NewsItemNames.vue";
import { newsBuyers, newsTitle } from "./model";

// 「あなたへ」の1件。引き受けるか、ありがとうを返す。主のボタンは1画面に1つなので、いちばん上の依頼だけ(primary)。
defineProps<{
  news: NewsRequest;
  href: Href;
  primary: boolean;
  busy: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ accept: []; thank: [] }>();
</script>

<template>
  <article class="flex flex-col gap-3 rounded-card bg-surface p-4">
    <div class="flex items-center gap-3">
      <DangoAvatar v-if="news.canAccept && news.from.avatar" :avatar="news.from.avatar" />
      <h3 class="min-w-0 flex-1 text-title break-words">
        {{ news.canAccept ? newsTitle(news) : `${newsBuyers(news)}が全部買いました` }}
      </h3>
      <span class="shrink-0 font-display text-body text-ink-muted">
        {{ jstTime(news.doneAt ?? news.createdAt) }}
      </span>
    </div>
    <div>
      <p :class="news.canAccept ? 'text-heading' : 'text-item'" class="break-words">
        <NewsItemNames :news="news" />
      </p>
      <p v-if="news.canAccept && news.message" class="text-body break-words text-ink-muted">
        「{{ news.message }}」
      </p>
    </div>
    <AppButton
      :variant="primary ? 'primary' : 'secondary'"
      :label="news.canAccept ? '引き受ける' : 'ありがとう'"
      :busy="busy"
      :disabled="disabled"
      busy-label="送っています…"
      @click="news.canAccept ? emit('accept') : emit('thank')"
    />
    <Link
      :href="href"
      class="flex min-h-touch items-center self-start text-title underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      {{ news.items.length }}品を見る
    </Link>
  </article>
</template>
