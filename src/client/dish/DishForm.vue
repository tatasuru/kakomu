<script setup lang="ts">
import { computed, ref } from "vue";
import {
  DISH_NAME_MAX,
  SERVINGS_MAX,
  SERVINGS_MIN,
  dishLimitMessage,
  dishNameSchema,
} from "../../shared/dish";
import type { DishQuota, DishRequest, RecentDish } from "../../shared/dish";
import { jstDotDate } from "../../shared/time";
import AppButton from "../components/AppButton.vue";
import AppIcon from "../components/AppIcon.vue";
import { TEXT_FIELD_CLASS } from "../formStyles";

// 料理を入れる(B2・D2 の左)。料理名・人数(F-6.1)・今月の残りの回数(F-6.8)・最近つくった料理(F-6.7)。
// initial は履歴の「また作る」(F-7.3)で渡す料理名と人数。入れるだけで、AI は人が押すまで呼ばない。
// submitVariant は「材料を調べる」の形。PC で右の列に「リストに追加」が並ぶ間は secondary にする(主ボタンは1つ)。
const props = defineProps<{
  recent: Array<RecentDish>;
  quota: DishQuota;
  busy: boolean;
  initial: DishRequest | null;
  submitVariant: "primary" | "secondary";
}>();
const emit = defineEmits<{ submit: [request: DishRequest] }>();

const dishName = ref(props.initial?.dishName ?? "");
const servings = ref(props.initial?.servings ?? 2);
const nameError = ref("");

/** 残りが少なくなったら色と文で知らせる(設計 §8.4)。 */
const LOW_REMAINING = 5;
const exhausted = computed(() => props.quota.remaining <= 0);

function checkName(): DishRequest["dishName"] | null {
  const parsed = dishNameSchema.safeParse(dishName.value);
  nameError.value = parsed.success ? "" : "料理名を入力してください。";
  return parsed.success ? parsed.data : null;
}

function submit() {
  const name = checkName();
  if (name !== null && !exhausted.value && !props.busy) {
    emit("submit", { dishName: name, servings: servings.value });
  }
}

/** 最近つくった料理を押すと、料理名と人数が入る(設計 §8.2)。 */
function pick(dish: RecentDish) {
  dishName.value = dish.dishName;
  servings.value = dish.servings;
  nameError.value = "";
}

const stepClass =
  "inline-flex size-touch items-center justify-center rounded-full border-control border-ink bg-surface text-item text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-disabled disabled:text-ink-muted";
</script>

<template>
  <form novalidate class="flex flex-col gap-6" @submit.prevent="submit">
    <div class="flex flex-col gap-2">
      <label for="dish-name" class="flex items-baseline gap-2">
        <span class="text-label-en">WHAT TO COOK</span>
        <span class="text-caption text-ink-muted">作りたい料理</span>
      </label>
      <input
        id="dish-name"
        v-model="dishName"
        type="text"
        :maxlength="DISH_NAME_MAX"
        autocomplete="off"
        enterkeyhint="search"
        placeholder="例: 肉じゃが"
        :aria-invalid="nameError ? 'true' : undefined"
        :aria-describedby="nameError ? 'dish-name-error' : undefined"
        :class="TEXT_FIELD_CLASS"
        @blur="dishName && checkName()"
        @input="nameError = ''"
      />
      <p v-if="nameError" id="dish-name-error" role="alert" class="text-body text-error">
        {{ nameError }}
      </p>
    </div>

    <div class="flex items-center justify-between gap-4 rounded-card bg-surface px-4 py-3">
      <span id="servings-label" class="flex items-baseline gap-2">
        <span class="text-label-en">SERVES</span>
        <span class="text-caption text-ink-muted">人数</span>
      </span>
      <div role="group" aria-labelledby="servings-label" class="flex items-center gap-3">
        <button
          type="button"
          aria-label="1人減らす"
          :disabled="servings <= SERVINGS_MIN"
          :class="stepClass"
          @click="servings = Math.max(SERVINGS_MIN, servings - 1)"
        >
          −
        </button>
        <span aria-live="polite" class="flex min-w-12 items-baseline justify-center gap-1">
          <span class="text-numeral">{{ servings }}</span>
          <span class="text-caption">人分</span>
        </span>
        <button
          type="button"
          aria-label="1人増やす"
          :disabled="servings >= SERVINGS_MAX"
          :class="stepClass"
          @click="servings = Math.min(SERVINGS_MAX, servings + 1)"
        >
          ＋
        </button>
      </div>
    </div>

    <div class="flex flex-col items-center gap-2">
      <AppButton
        :variant="submitVariant"
        type="submit"
        label="材料を調べる"
        busy-label="材料を調べています…"
        :busy="busy"
        :disabled="exhausted"
        class="w-full"
      />
      <p v-if="exhausted" class="text-body text-error">{{ dishLimitMessage(quota.limit) }}</p>
      <p
        v-else
        :class="quota.remaining <= LOW_REMAINING ? 'text-error' : 'text-ink-muted'"
        class="text-caption"
      >
        AI検索を1回使います・今月あと{{ quota.remaining }}回
      </p>
    </div>

    <section v-if="recent.length > 0" aria-labelledby="recent-title" class="flex flex-col gap-3">
      <div class="flex flex-col items-center lg:flex-row lg:items-baseline lg:gap-3">
        <span aria-hidden="true" class="text-section-title lg:text-compact-title">RECENT</span>
        <h2 id="recent-title" class="text-title">最近つくった料理</h2>
      </div>
      <ul class="rounded-card bg-surface px-4">
        <li
          v-for="dish in recent"
          :key="dish.dishName"
          class="border-b border-line last:border-b-0"
        >
          <button
            type="button"
            :aria-label="`${dish.dishName}・${dish.servings}人分を入れる`"
            class="flex min-h-row w-full items-center gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            @click="pick(dish)"
          >
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="text-item break-words">{{ dish.dishName }}</span>
              <span class="text-caption text-ink-muted">{{ dish.servings }}人分</span>
            </span>
            <span class="font-display text-caption text-ink-muted">
              {{ jstDotDate(dish.createdAt) }}
            </span>
            <span
              class="inline-flex size-7 shrink-0 items-center justify-center rounded-full border-control border-ink"
            >
              <AppIcon name="arrow-right" :size="16" />
            </span>
          </button>
        </li>
      </ul>
    </section>
  </form>
</template>
