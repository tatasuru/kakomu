<script setup lang="ts">
import type { ListRequest } from "../../shared/requests";
import AppButton from "../components/AppButton.vue";
import AppIcon from "../components/AppIcon.vue";
import { bannerMessage } from "./requests";

// 通知から開いたときの帯(docs/specs/web-push.md の「通知から開いたとき」)。
// 頼まれた人には「引き受ける」、頼んだ人には全部買われた後に「ありがとう」を出す。
// onlyThis は、その依頼の品目だけに絞って見る切り替え。
defineProps<{ request: ListRequest; busy: boolean }>();
const emit = defineEmits<{ accept: []; thank: []; close: [] }>();
const onlyThis = defineModel<boolean>("onlyThis", { required: true });
</script>

<!-- スマホは縦に積み、閉じるボタンを右上に置く。PC は場所を取らないよう、文・操作・閉じるを1行に並べる。 -->
<template>
  <section
    aria-label="依頼"
    class="relative flex flex-col gap-3 rounded-card bg-surface p-4 lg:flex-row lg:items-center lg:gap-6 lg:py-2"
  >
    <div class="flex min-w-0 flex-col pr-8 lg:flex-1 lg:pr-0">
      <p role="status" class="text-title break-words">{{ bannerMessage(request) }}</p>
      <p v-if="request.message" class="text-body break-words text-ink-muted">
        「{{ request.message }}」
      </p>
    </div>
    <AppButton
      v-if="request.canAccept"
      variant="primary"
      class="lg:w-48 lg:shrink-0"
      label="引き受ける"
      :busy="busy"
      busy-label="送っています…"
      @click="emit('accept')"
    />
    <AppButton
      v-else-if="request.canThank"
      variant="primary"
      class="lg:w-48 lg:shrink-0"
      label="ありがとう"
      :busy="busy"
      busy-label="送っています…"
      @click="emit('thank')"
    />
    <button
      v-if="!request.done"
      type="button"
      :aria-pressed="onlyThis"
      class="flex min-h-touch items-center self-start text-title underline lg:shrink-0 lg:self-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="onlyThis = !onlyThis"
    >
      {{ onlyThis ? "すべての品目を見る" : "この依頼の品目だけ見る" }}
    </button>
    <button
      type="button"
      aria-label="依頼の帯を閉じる"
      class="absolute top-2 right-2 inline-flex size-touch items-center justify-center rounded-full text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:static lg:-mr-2 lg:shrink-0"
      @click="emit('close')"
    >
      <AppIcon name="x" :size="20" />
    </button>
  </section>
</template>
