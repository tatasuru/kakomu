<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, useTemplateRef, watch } from "vue";
import { parseItemInput } from "../../shared/parseItemInput";
import { ITEM_MULTIPLIER_MAX, addItemRequestSchema } from "../../shared/schemas";
import type { AddItemRequest } from "../../shared/schemas";
import { QUANTITY_MAX } from "../../shared/units";
import AppIcon from "../components/AppIcon.vue";
import ItemSuggestions from "./ItemSuggestions.vue";
import type { Suggestion } from "./suggest";

// 品目の入力欄と「×N」(F-3.1・F-4.2)と候補(F-3.2)。送ると、読み取った名前・数・単位(F-4.3)と、
// 画面がつくった id を渡す。候補を選ぶと、その名前で同じく渡す(売り場・数・単位は追加の処理が決める)。
const props = defineProps<{ suggest: (query: string) => ReadonlyArray<Suggestion> }>();
const emit = defineEmits<{ add: [request: AddItemRequest] }>();

const text = ref("");
const multiplier = ref(1);
const multiplierOpen = ref(false);
const error = ref("");
const input = useTemplateRef<HTMLInputElement>("input");
const ids = { error: useId(), multiplier: useId(), suggestions: useId() };

/** 打つのが止まって300ms後に絞り込む(設計 §6.7)。空にしたときは待たずに「よく買うもの」に戻す。 */
const SUGGEST_DELAY_MS = 300;
const query = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(timer));
// v-model は変換の途中(compositionstart〜compositionend)で text を変えないので、変換中は絞り込まない。
watch(text, (value) => {
  clearTimeout(timer);
  if (value.trim()) {
    timer = setTimeout(() => (query.value = value.trim()), SUGGEST_DELAY_MS);
  } else {
    query.value = "";
  }
});

const options = computed(() => props.suggest(query.value));
const focused = ref(false);
const dismissed = ref(false);
const open = computed(() => focused.value && !dismissed.value);
const active = ref(-1);
watch(options, () => (active.value = -1));

function send(fields: { name: string; quantity?: number; unit?: string }) {
  const request = addItemRequestSchema.safeParse({
    id: crypto.randomUUID(),
    ...fields,
    ...(multiplier.value > 1 && { multiplier: multiplier.value }),
  });
  if (!request.success) {
    error.value = `数は${QUANTITY_MAX}までにしてください。`;
    return;
  }
  emit("add", request.data);
  // 足したら候補を閉じる。打つか ↓ を押せば、また開く。
  dismissed.value = true;
  text.value = "";
  multiplier.value = 1;
  multiplierOpen.value = false;
  error.value = "";
}

function submit() {
  const parsed = parseItemInput(text.value);
  if (parsed.name) {
    send(parsed);
    endInputOnPhone();
  }
}

/** SP は足したら入力を終えてキーボードを閉じる。PC は続けて打てるよう、入力欄に残す。 */
function endInputOnPhone() {
  if (matchMedia("(width < 64rem)").matches) {
    input.value?.blur();
  }
}

function pick(index: number) {
  const option = options.value[index];
  if (option) {
    send({ name: option.name });
    endInputOnPhone();
  }
}

/** ↑↓ で候補の間を回る(WAI-ARIA の combobox)。閉じていれば開く。 */
function moveActive(delta: 1 | -1) {
  if (!open.value) {
    reopen();
    return;
  }
  const count = options.value.length;
  if (count === 0) {
    return;
  }
  active.value =
    active.value === -1 ? (delta === 1 ? 0 : count - 1) : (active.value + delta + count) % count;
  document
    .getElementById(`${ids.suggestions}-${active.value}`)
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** 打つ・フォーカスし直すと、Esc で閉じた候補を開き直す。 */
function reopen() {
  error.value = "";
  dismissed.value = false;
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) {
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    moveActive(event.key === "ArrowDown" ? 1 : -1);
  } else if (event.key === "Enter" && open.value && active.value >= 0) {
    event.preventDefault();
    pick(active.value);
  } else if (event.key === "Escape" && open.value) {
    dismissed.value = true;
    active.value = -1;
  }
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
  <form novalidate class="relative flex flex-col gap-2" @submit.prevent="submit">
    <ItemSuggestions
      :id="ids.suggestions"
      :open="open"
      :query="query"
      :options="options"
      :active="active"
      :multiplier="multiplier"
      @pick="pick"
    />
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
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="open"
          :aria-controls="ids.suggestions"
          :aria-activedescendant="open && active >= 0 ? `${ids.suggestions}-${active}` : undefined"
          placeholder="品目を入力(食品も日用品も)"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? ids.error : undefined"
          class="h-full min-w-0 flex-1 rounded-l-pill bg-transparent pr-2 pl-6 text-item text-ink outline-none placeholder:text-ink-muted"
          @input="reopen"
          @focus="
            focused = true;
            reopen();
          "
          @blur="focused = false"
          @keydown="onKeydown"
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
      <!-- 押した瞬間に入力欄からフォーカスが外れると、SP ではキーボードと一緒に入力欄の位置が動き、
           指を離した所にボタンが無くなって追加されない。押し始めではフォーカスを動かさない。 -->
      <button
        type="submit"
        :disabled="!text.trim()"
        @pointerdown.prevent
        class="inline-flex size-input shrink-0 items-center justify-center gap-2 rounded-full bg-ink text-title lg:w-auto lg:rounded-pill lg:px-6 text-ink-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-control disabled:border-disabled disabled:bg-surface disabled:text-ink-muted"
      >
        <AppIcon name="plus" :size="20" />
        <span class="max-lg:sr-only">追加する</span>
      </button>
    </div>
    <p v-if="error" :id="ids.error" role="alert" class="text-body text-error">{{ error }}</p>
  </form>
</template>
