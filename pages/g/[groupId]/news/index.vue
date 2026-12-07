<script setup lang="ts">
import { useParams } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed } from "vue";
import AppButton from "../../../../src/client/components/AppButton.vue";
import AppHeader from "../../../../src/client/components/AppHeader.vue";
import EmptyState from "../../../../src/client/components/EmptyState.vue";
import { groupNews } from "../../../../src/client/news/model";
import NewsCard from "../../../../src/client/news/NewsCard.vue";
import NewsRow from "../../../../src/client/news/NewsRow.vue";
import { useNews } from "../../../../src/client/news/useNews";
import { jstDotDate, jstWeekdayEn } from "../../../../src/shared/time";
import type { Props } from "./index.server";

// おしらせ(docs/specs/news.md)。依頼1回を1件にまとめ、返事を待たれているものを上に出す。
const props = defineProps<Props>();
const { groupId } = useParams<"/g/[groupId]">();
const { replyingId, reply } = useNews(groupId, () => props);

const news = computed(() => groupNews(props.requests));
const listHref = routeUrl("/g/[groupId]", { params: { groupId } });
const detailHref = (requestId: string) =>
  routeUrl("/g/[groupId]/news/[requestId]", { params: { groupId, requestId } });
</script>

<template>
  <AppHeader band="orange" band-title="NEWS" title="おしらせ" />

  <main class="flex flex-1 flex-col gap-8 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <section v-if="news.forYou.length > 0" aria-labelledby="for-you" class="flex flex-col gap-3">
      <div class="flex flex-col items-center">
        <span aria-hidden="true" class="text-section-title">FOR YOU</span>
        <h2 id="for-you" class="text-title">あなたへ</h2>
      </div>
      <NewsCard
        v-for="(request, index) in news.forYou"
        :key="request.id"
        :news="request"
        :href="detailHref(request.id)"
        :primary="index === 0"
        :busy="replyingId === request.id"
        :disabled="replyingId !== null"
        @accept="reply('accept', request.id)"
        @thank="reply('thank', request.id)"
      />
    </section>

    <section v-if="news.open.length > 0" aria-labelledby="open" class="flex flex-col gap-3">
      <div class="flex flex-col items-center">
        <span aria-hidden="true" class="text-section-title">IN PROGRESS</span>
        <h2 id="open" class="text-title">進んでいる依頼</h2>
      </div>
      <ul class="rounded-card bg-surface px-4">
        <NewsRow
          v-for="request in news.open"
          :key="request.id"
          :news="request"
          :href="detailHref(request.id)"
        />
      </ul>
    </section>

    <section
      v-for="day in news.days"
      :key="day.dayStart"
      :aria-labelledby="`day-${day.dayStart}`"
      class="flex flex-col gap-3"
    >
      <div class="flex items-baseline justify-center gap-2">
        <h2 :id="`day-${day.dayStart}`" class="text-compact-title">
          {{ jstDotDate(day.dayStart) }}<span class="sr-only">に終わった依頼</span>
        </h2>
        <span class="text-label-en text-ink-muted">{{ jstWeekdayEn(day.dayStart) }}</span>
      </div>
      <ul class="rounded-card bg-surface px-4">
        <NewsRow
          v-for="request in day.news"
          :key="request.id"
          :news="request"
          :href="detailHref(request.id)"
        />
      </ul>
    </section>

    <EmptyState
      v-if="requests.length === 0"
      message="まだ依頼はありません。"
      hint="リストの「頼む！」で家族に頼むと、返事と履歴がここに並びます。"
    >
      <AppButton variant="secondary" :href="listHref" label="リストを開く" />
    </EmptyState>
    <p v-else class="text-center text-caption text-ink-muted">頼んでから30日で消えます。</p>
  </main>
</template>
