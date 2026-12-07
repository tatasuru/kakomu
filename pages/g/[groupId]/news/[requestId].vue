<script setup lang="ts">
import { useParams } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed } from "vue";
import AppButton from "../../../../src/client/components/AppButton.vue";
import AppHeader from "../../../../src/client/components/AppHeader.vue";
import AppIcon from "../../../../src/client/components/AppIcon.vue";
import EmptyState from "../../../../src/client/components/EmptyState.vue";
import { formatQuantity } from "../../../../src/client/list/model";
import CancelRequest from "../../../../src/client/news/CancelRequest.vue";
import { newsBuyers, newsTitle, personLabel } from "../../../../src/client/news/model";
import { useNews } from "../../../../src/client/news/useNews";
import { jstDotDate, jstTime } from "../../../../src/shared/time";
import type { Props } from "./[requestId].server";

// 依頼1件の画面(docs/specs/news.md)。どこまで進んだかと、どの品目を誰が買ったか。
const props = defineProps<Props>();
const { groupId } = useParams<"/g/[groupId]">();
const { clientId, replyingId, reply } = useNews(groupId, () => props);

const request = computed(() => props.requests.at(0));
const newsHref = routeUrl("/g/[groupId]/news", { params: { groupId } });
const listHref = routeUrl("/g/[groupId]", { params: { groupId } });

const steps = computed(() => {
  const news = request.value;
  if (!news) {
    return [];
  }
  const bought = news.items.filter((item) => item.bought).length;
  const buyers = newsBuyers(news);
  return [
    { label: `${personLabel(news.from)}が頼みました`, at: news.createdAt },
    {
      label: news.accepted ? `${personLabel(news.accepted)}が引き受けました` : "引き受ける",
      at: news.acceptedAt,
    },
    {
      label:
        news.doneAt === null
          ? `全部買う(${news.items.length}品のうち${bought}品)`
          : `${buyers ? `${buyers}が` : ""}全部買いました`,
      at: news.doneAt,
    },
    { label: "ありがとう", at: news.thankedAt },
  ];
});
</script>

<template>
  <AppHeader
    band="orange"
    band-title="REQUEST"
    :title="request ? `${newsTitle(request)}の依頼` : '依頼'"
    :back="{ href: newsHref, label: 'おしらせに戻る' }"
  />

  <main class="flex flex-1 flex-col gap-8 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <template v-if="request">
      <div class="flex flex-col items-center text-center">
        <p v-if="request.message" class="text-heading break-words">「{{ request.message }}」</p>
        <p class="font-display text-body text-ink-muted">{{ jstDotDate(request.createdAt) }}</p>
      </div>

      <section aria-labelledby="progress" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <span aria-hidden="true" class="text-section-title">PROGRESS</span>
          <h2 id="progress" class="text-title">いまどこまで</h2>
        </div>
        <ol class="rounded-card bg-surface px-4 py-3">
          <li v-for="step in steps" :key="step.label" class="flex min-h-touch items-center gap-3">
            <span
              :class="step.at === null ? 'border-ink' : 'border-turquoise bg-turquoise'"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-control"
            >
              <AppIcon v-if="step.at !== null" name="check" :size="16" />
            </span>
            <span
              :class="{ 'text-ink-muted': step.at === null }"
              class="min-w-0 flex-1 text-title break-words"
            >
              {{ step.label }}<span v-if="step.at === null" class="sr-only">(まだ)</span>
            </span>
            <span v-if="step.at !== null" class="font-display text-body text-ink-muted">
              {{ jstTime(step.at) }}
            </span>
          </li>
        </ol>
        <AppButton
          v-if="request.canAccept"
          variant="primary"
          label="引き受ける"
          :busy="replyingId !== null"
          busy-label="送っています…"
          @click="reply('accept', request.id)"
        />
        <AppButton
          v-else-if="request.canThank"
          variant="primary"
          label="ありがとう"
          :busy="replyingId !== null"
          busy-label="送っています…"
          @click="reply('thank', request.id)"
        />
      </section>

      <section aria-labelledby="items" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <span aria-hidden="true" class="text-section-title">ITEMS</span>
          <h2 id="items" class="text-title">頼んだ{{ request.items.length }}品</h2>
        </div>
        <ul class="rounded-card bg-surface px-4">
          <li
            v-for="item in request.items"
            :key="item.id"
            class="flex min-h-row items-center gap-3 border-b border-line py-2 last:border-b-0"
          >
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="text-item break-words">{{ item.name }}</span>
              <span class="text-caption text-ink-muted">
                <template v-if="item.buyer && item.purchasedAt !== null">
                  {{ personLabel(item.buyer) }}が購入・<span class="font-display">{{
                    jstTime(item.purchasedAt)
                  }}</span>
                </template>
                <template v-else>まだ買っていません</template>
              </span>
            </span>
            <span class="shrink-0 text-body">{{ formatQuantity(item.quantity, item.unit) }}</span>
          </li>
        </ul>
        <AppButton
          v-if="request.doneAt === null"
          variant="secondary"
          :href="`${listHref}?request=${request.id}`"
          label="リストで見る"
        />
      </section>

      <section
        v-if="request.from.isMe && request.doneAt === null"
        aria-label="依頼の操作"
        class="flex flex-col"
      >
        <CancelRequest :group-id="groupId" :request-id="request.id" :client-id="clientId" />
      </section>
    </template>

    <EmptyState
      v-else
      message="この依頼は見つかりません。"
      hint="取り消されたか、頼んでから30日を過ぎました。"
    >
      <AppButton variant="secondary" :href="newsHref" label="おしらせに戻る" />
    </EmptyState>
  </main>
</template>
