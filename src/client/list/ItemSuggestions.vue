<script setup lang="ts">
import { computed } from "vue";
import { addedAmount } from "../../shared/placement";
import { formatQuantity } from "./model";
import type { Suggestion } from "./suggest";

// 候補の欄(F-3.2・F-3.3・設計 §6.7)。入力欄が combobox で、ここが listbox。フォーカスは入力欄に残し、
// 選んでいる候補は入力欄の aria-activedescendant で伝える。スマホは入力バーの上に横に流れるチップ、
// PC は入力欄の下に重ねる行。どちらも位置を absolute にして、出し入れで入力欄も下の内容も動かさない。
const props = defineProps<{
  id: string;
  open: boolean;
  query: string;
  options: ReadonlyArray<Suggestion>;
  active: number;
  multiplier: number;
}>();
const emit = defineEmits<{ pick: [index: number] }>();

/**
 * 中身が変わったら、見出しと候補の要素を作り直す。同じ要素の中身だけを替えると、幅の変わったチップの後ろが
 * 横にずれ、ブラウザはそれをレイアウトシフトに数える(P2-4 で測った)。新しく入れた要素はずれに数えない。
 */
const contentKey = computed(
  () => `${props.query}\n${props.options.map((o) => `${o.key}:${o.inList}`).join("\n")}`,
);

const label = computed(() => (props.query ? `「${props.query}」の候補` : "よく買うもの"));

/** 押すと足す数(「×N」を掛けた後)。決まっていなければ出さない(AI が決める)。 */
function amountOf(option: Suggestion): string {
  if (!option.amount) {
    return "";
  }
  const { quantity, unit } = addedAmount({ multiplier: props.multiplier }, option.amount);
  return formatQuantity(quantity, unit);
}

/** スマホはチップ(デザインシステムの Chip)、PC は行。選んでいる候補は地の色と輪で示す。 */
function optionClass(option: Suggestion, active: boolean): string {
  if (option.inList) {
    return "cursor-not-allowed border-disabled bg-cream text-border-control lg:bg-transparent";
  }
  return active
    ? "cursor-pointer border-ink bg-cream text-ink outline-2 -outline-offset-2 outline-ink"
    : "cursor-pointer border-ink bg-surface text-ink lg:bg-transparent lg:hover:bg-cream";
}
</script>

<template>
  <!-- スマホ: 入力バーの後ろから上へ出す。下の端を入力バーの角丸の分だけ入力バーに潜らせ、角の隙間を埋める。 -->
  <div
    :class="
      open
        ? 'visible translate-y-0 opacity-100'
        : 'invisible translate-y-4 opacity-0 lg:-translate-y-1.5'
    "
    class="absolute -inset-x-4 bottom-[calc(100%+var(--spacing)*3-var(--radius-sheet))] -z-10 flex h-[calc(var(--spacing)*8+var(--spacing-touch)+var(--spacing)*4+var(--radius-sheet))] flex-col rounded-t-sheet bg-surface pb-(--radius-sheet) transition-[translate,opacity,visibility] duration-200 will-change-opacity lg:inset-x-0 lg:top-full lg:bottom-auto lg:z-20 lg:mt-2 lg:h-auto lg:rounded-card lg:border-control lg:border-border-control lg:p-2"
  >
    <div
      :key="`head-${contentKey}`"
      class="flex h-8 shrink-0 items-baseline gap-2 px-4 pt-3 lg:h-auto lg:px-3 lg:pt-1.5 lg:pb-2"
    >
      <span aria-hidden="true" class="text-label-en">{{ query ? "SEARCH" : "OFTEN" }}</span>
      <span class="text-caption text-ink-muted">{{ label }}</span>
      <span class="ml-auto text-caption text-ink-muted max-lg:hidden"
        >↑↓ で選んで Enter で追加</span
      >
    </div>
    <div
      :key="`list-${contentKey}`"
      class="flex min-h-0 flex-1 items-center px-4 lg:block lg:min-h-[calc(var(--spacing-touch)*6)] lg:px-0"
    >
      <ul
        :id="id"
        role="listbox"
        :aria-label="label"
        class="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-visible"
      >
        <li
          v-for="(option, index) in options"
          :id="`${id}-${index}`"
          :key="option.key"
          role="option"
          :aria-selected="index === active"
          :aria-disabled="option.inList || undefined"
          :class="optionClass(option, index === active)"
          class="flex min-h-touch shrink-0 items-center gap-1.5 rounded-pill border-control px-3.5 whitespace-nowrap lg:gap-3 lg:rounded-thumb lg:border-0 lg:px-3"
          @mousedown.prevent
          @click="emit('pick', index)"
        >
          <span class="text-title lg:min-w-0 lg:flex-1 lg:truncate">{{ option.name }}</span>
          <span class="w-28 shrink-0 text-caption text-ink-muted max-lg:hidden">
            {{ option.storeName }}
          </span>
          <span :class="option.inList || 'text-ink-muted'" class="text-body lg:w-24 lg:text-right">
            {{ option.inList ? "リストにあり" : amountOf(option) }}
          </span>
        </li>
      </ul>
      <p v-if="options.length === 0" class="text-body text-ink-muted lg:p-3">
        {{
          query
            ? "候補はありません。送ると売り場をAIが判定します。"
            : "買ったものが、ここに出ます。"
        }}
      </p>
    </div>
  </div>
</template>
