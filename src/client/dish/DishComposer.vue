<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";
import {
  DEFAULT_SERVINGS,
  DISH_NAME_MAX,
  SERVINGS_MAX,
  SERVINGS_MIN,
  dishLimitMessage,
  dishNameSchema,
} from "../../shared/dish";
import type { DishQuota, DishRequest, RecentDish } from "../../shared/dish";
import { jstDotDate } from "../../shared/time";
import AppIcon from "../components/AppIcon.vue";
import ComposerPanel from "../components/ComposerPanel.vue";
import CountPill from "../components/CountPill.vue";

// 料理名と人数の入力欄(F-6.1)。形と動きはリストの入力欄(ItemComposer)と同じ。フォーカスがある間だけ、
// 最近つくった料理(F-6.7)と今月の残りの回数(F-6.8)を出す。
// initial は履歴の「また作る」(F-7.3)で渡す料理名と人数。入れるだけで、AI は人が押すまで呼ばない。
const props = defineProps<{
  recent: Array<RecentDish>;
  quota: DishQuota;
  busy: boolean;
  initial: DishRequest | null;
}>();
const emit = defineEmits<{ submit: [request: DishRequest] }>();

const dishName = ref(props.initial?.dishName ?? "");
const servings = ref(props.initial?.servings ?? props.recent[0]?.servings ?? DEFAULT_SERVINGS);
const servingsOpen = ref(false);
const error = ref("");
const input = useTemplateRef<HTMLInputElement>("input");
const errorId = useId();

/** 残りが少なくなったら色で知らせる(設計 §8.4)。 */
const LOW_REMAINING = 5;
const exhausted = computed(() => props.quota.remaining <= 0);

const focused = ref(false);
const dismissed = ref(false);
const panelOpen = computed(() => focused.value && !dismissed.value && !servingsOpen.value);

function onFocusOut(event: FocusEvent) {
  const form = event.currentTarget as HTMLElement;
  focused.value = form.contains(event.relatedTarget as Node | null);
}

/** Esc で閉じた欄は、打つ・フォーカスし直すと開き直す。変換を取り消す Esc では閉じない。 */
function onEscape(event: KeyboardEvent) {
  dismissed.value = !event.isComposing;
}

function reopen() {
  error.value = "";
  dismissed.value = false;
}

function checkName(): string | null {
  const parsed = dishNameSchema.safeParse(dishName.value);
  error.value = parsed.success ? "" : "料理名を入力してください。";
  return parsed.success ? parsed.data : null;
}

function submit() {
  const name = checkName();
  if (name === null || exhausted.value || props.busy) {
    return;
  }
  dismissed.value = true;
  servingsOpen.value = false;
  // SP は入力を終えてキーボードを閉じる。PC は入力欄に残す。
  if (matchMedia("(width < 64rem)").matches) {
    input.value?.blur();
  }
  emit("submit", { dishName: name, servings: servings.value });
}

/** 最近つくった料理を押すと、料理名と人数が入る(設計 §8.2)。 */
function pick(dish: RecentDish) {
  dishName.value = dish.dishName;
  servings.value = dish.servings;
  error.value = "";
}
</script>

<template>
  <form
    novalidate
    class="relative flex flex-col gap-2"
    @submit.prevent="submit"
    @focusin="focused = true"
    @focusout="onFocusOut"
    @keydown.esc="onEscape"
  >
    <div class="flex items-center gap-2">
      <div
        class="flex h-input min-w-0 flex-1 items-center rounded-pill border-control border-ink bg-surface pr-1.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink"
      >
        <label for="dish-name" class="sr-only">材料を調べる料理</label>
        <input
          id="dish-name"
          ref="input"
          v-model="dishName"
          type="text"
          :maxlength="DISH_NAME_MAX"
          autocomplete="off"
          enterkeyhint="search"
          placeholder="ほかの料理を調べる"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? errorId : undefined"
          class="h-full min-w-0 flex-1 rounded-l-pill bg-transparent pr-2 pl-6 text-item text-ink outline-none placeholder:text-ink-muted"
          @focus="reopen"
          @input="reopen"
          @blur="dishName && checkName()"
        />
        <CountPill
          v-model="servings"
          v-model:open="servingsOpen"
          unit="人分"
          step="1人"
          group-label="人数"
          :min="SERVINGS_MIN"
          :max="SERVINGS_MAX"
        >
          <span class="text-title">{{ servings }}人分</span>
        </CountPill>
      </div>
      <!-- 押し始めではフォーカスを動かさない。動かすと、SP では指を離した所にボタンが無くなる(ItemComposer と同じ)。 -->
      <button
        type="submit"
        :aria-label="busy ? '材料を調べています…' : '材料を調べる'"
        :aria-busy="busy || undefined"
        :disabled="!dishName.trim() || busy || exhausted"
        class="inline-flex size-input shrink-0 items-center justify-center rounded-full bg-ink text-ink-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-control disabled:border-disabled disabled:bg-surface disabled:text-ink-muted"
        @pointerdown.prevent
      >
        <AppIcon name="arrow-right" :size="20" />
      </button>
    </div>
    <p v-if="error" :id="errorId" role="alert" class="text-body text-error">{{ error }}</p>

    <ComposerPanel :open="panelOpen">
      <div class="flex flex-col gap-2 px-4 pt-3 lg:p-2">
        <template v-if="recent.length > 0">
          <div class="flex items-baseline gap-2">
            <span aria-hidden="true" class="text-label-en">RECENT</span>
            <span class="text-caption text-ink-muted">最近つくった料理</span>
          </div>
          <ul
            aria-label="最近つくった料理"
            class="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] lg:flex-wrap"
          >
            <li v-for="dish in recent" :key="dish.id" class="shrink-0">
              <button
                type="button"
                :aria-label="`${dish.dishName}・${dish.servings}人分を入力欄に入れる`"
                class="flex min-h-touch items-center gap-1.5 rounded-pill border-control border-ink bg-surface px-3.5 whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink lg:hover:bg-cream"
                @mousedown.prevent
                @click="pick(dish)"
              >
                <span class="text-title">{{ dish.dishName }}</span>
                <span class="font-display text-body text-ink-muted">
                  {{ jstDotDate(dish.createdAt).slice(5) }}
                </span>
              </button>
            </li>
          </ul>
        </template>
        <p v-if="exhausted" class="text-caption text-error">{{ dishLimitMessage(quota.limit) }}</p>
        <p
          v-else
          :class="quota.remaining <= LOW_REMAINING ? 'text-error' : 'text-ink-muted'"
          class="text-caption"
        >
          AI検索を1回使います・今月あと{{ quota.remaining }}回
        </p>
      </div>
    </ComposerPanel>
  </form>
</template>
