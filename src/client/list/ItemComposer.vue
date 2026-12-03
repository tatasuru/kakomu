<script setup lang="ts">
import { ref, useId, useTemplateRef } from "vue";
import { parseItemInput } from "../../shared/parseItemInput";
import { ITEM_MULTIPLIER_MAX, addItemRequestSchema } from "../../shared/schemas";
import type { AddItemRequest } from "../../shared/schemas";
import { QUANTITY_MAX } from "../../shared/units";
import AppIcon from "../components/AppIcon.vue";

// 品目の入力欄と「×N」(F-3.1・F-4.2)。送ると、読み取った名前・数・単位(F-4.3)と、画面がつくった id を渡す。
// 候補(P2-4)は、入力欄の行の上(スマホ)・下(PC)に足す。
const emit = defineEmits<{ add: [request: AddItemRequest] }>();

const text = ref("");
const multiplier = ref(1);
const multiplierOpen = ref(false);
const error = ref("");
const input = useTemplateRef<HTMLInputElement>("input");
const ids = { error: useId(), multiplier: useId() };

function submit() {
  const parsed = parseItemInput(text.value);
  if (!parsed.name) {
    return;
  }
  const request = addItemRequestSchema.safeParse({
    id: crypto.randomUUID(),
    ...parsed,
    ...(multiplier.value > 1 && { multiplier: multiplier.value }),
  });
  if (!request.success) {
    error.value = `数は${QUANTITY_MAX}までにしてください。`;
    return;
  }
  emit("add", request.data);
  text.value = "";
  multiplier.value = 1;
  multiplierOpen.value = false;
  error.value = "";
}

function stepMultiplier(delta: 1 | -1) {
  multiplier.value = Math.min(Math.max(multiplier.value + delta, 1), ITEM_MULTIPLIER_MAX);
}

/** 「×N」の欄の外へフォーカスが出たら閉じる。 */
function closeOnLeave(event: FocusEvent) {
  const wrapper = event.currentTarget as HTMLElement;
  if (!wrapper.contains(event.relatedTarget as Node | null)) {
    multiplierOpen.value = false;
  }
}

defineExpose({ focus: () => input.value?.focus() });

const roundButton =
  "inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control border-current text-item focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:cursor-not-allowed disabled:opacity-40";
</script>

<template>
  <form novalidate class="flex flex-col gap-2" @submit.prevent="submit">
    <div class="flex items-center gap-2">
      <!-- 入力欄と「×N」を1つの枠に入れる。枠の線は入力欄の線を兼ね、キーボードで入ったときだけ枠に輪を出す。 -->
      <div
        class="flex h-input min-w-0 flex-1 items-center rounded-pill border-control border-ink bg-surface pr-1.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink"
      >
        <label for="item-input" class="sr-only">品目を追加</label>
        <input
          id="item-input"
          ref="input"
          v-model="text"
          type="text"
          maxlength="40"
          autocomplete="off"
          enterkeyhint="send"
          placeholder="品目を入力(食品も日用品も)"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? ids.error : undefined"
          class="h-full min-w-0 flex-1 rounded-l-pill bg-transparent pr-2 pl-6 text-item text-ink outline-none placeholder:text-ink-muted"
          @input="error = ''"
        />
        <div class="relative" @focusout="closeOnLeave" @keydown.esc="multiplierOpen = false">
          <button
            type="button"
            :aria-expanded="multiplierOpen"
            :aria-controls="ids.multiplier"
            :aria-label="`${multiplier}つ分。押すと数を変えられます`"
            :class="multiplier > 1 ? 'bg-ink text-ink-inverse' : 'bg-cream text-ink'"
            class="inline-flex h-touch min-w-14 items-center justify-center rounded-pill px-3 font-display text-item font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            @click="multiplierOpen = !multiplierOpen"
          >
            ×{{ multiplier }}
          </button>
          <div
            v-show="multiplierOpen"
            :id="ids.multiplier"
            role="group"
            aria-label="いくつ分か"
            class="absolute right-0 bottom-full z-20 mb-2 flex w-60 flex-col gap-3 rounded-card bg-ink p-4 text-ink-inverse lg:top-full lg:bottom-auto lg:mt-2 lg:mb-0"
          >
            <div class="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="1つ減らす"
                :disabled="multiplier <= 1"
                :class="roundButton"
                @click="stepMultiplier(-1)"
              >
                −
              </button>
              <span aria-live="polite" class="text-title">
                <span class="text-numeral">{{ multiplier }}</span> つ分
              </span>
              <button
                type="button"
                aria-label="1つ増やす"
                :disabled="multiplier >= ITEM_MULTIPLIER_MAX"
                :class="roundButton"
                @click="stepMultiplier(1)"
              >
                ＋
              </button>
            </div>
            <p class="text-caption text-ink-on-dark-muted">
              「卵2パック」「牛乳 2」のように打っても指定できます。
            </p>
          </div>
        </div>
      </div>
      <!-- スマホは幅が足りないので丸い「＋」だけにし、文字は読み上げにだけ渡す。PC は文字も見せる。 -->
      <button
        type="submit"
        :disabled="!text.trim()"
        class="inline-flex size-input shrink-0 items-center justify-center gap-2 rounded-full bg-ink text-title lg:w-auto lg:rounded-pill lg:px-6 text-ink-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-control disabled:border-disabled disabled:bg-surface disabled:text-ink-muted"
      >
        <AppIcon name="plus" :size="20" />
        <span class="max-lg:sr-only">追加する</span>
      </button>
    </div>
    <p v-if="error" :id="ids.error" role="alert" class="text-body text-error">{{ error }}</p>
  </form>
</template>
