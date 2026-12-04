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

<template>
  <section aria-label="依頼" class="flex flex-col gap-3 rounded-card bg-surface p-4">
    <div class="flex items-start gap-3">
      <div class="flex min-w-0 flex-1 flex-col">
        <p role="status" class="text-title break-words">{{ bannerMessage(request) }}</p>
        <p v-if="request.message" class="text-body break-words text-ink-muted">
          「{{ request.message }}」
        </p>
      </div>
      <button
        type="button"
        aria-label="依頼の帯を閉じる"
        class="-mt-2 -mr-2 inline-flex size-touch shrink-0 items-center justify-center rounded-full text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        @click="emit('close')"
      >
        <AppIcon name="x" :size="20" />
      </button>
    </div>
    <AppButton
      v-if="request.canAccept"
      variant="primary"
      label="引き受ける"
      :busy="busy"
      busy-label="送っています…"
      @click="emit('accept')"
    />
    <AppButton
      v-else-if="request.canThank"
      variant="primary"
      label="ありがとう"
      :busy="busy"
      busy-label="送っています…"
      @click="emit('thank')"
    />
    <button
      v-if="!request.done"
      type="button"
      :aria-pressed="onlyThis"
      class="flex min-h-touch items-center self-start text-title underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="onlyThis = !onlyThis"
    >
      {{ onlyThis ? "すべての品目を見る" : "この依頼の品目だけ見る" }}
    </button>
  </section>
</template>
