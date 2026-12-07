<script setup lang="ts">
import { useId } from "vue";

// 入力欄の右端のピル(リストの「×N」、料理・食材の「3人分」)。押すと −/＋ の欄を重ねて出す。スマホは上、PC は下。
// slot はピルの中身、hint は −/＋ の下に添える文。欄の外へフォーカスが出たら閉じる。
defineProps<{
  /** 数の後に付ける語(「つ分」「人分」)。 */
  unit: string;
  /** 1回に増減する量の読み上げ(「1つ」「1人」)。 */
  step: string;
  /** −/＋ の欄の読み上げの名前。 */
  groupLabel: string;
  min: number;
  max: number;
  /** ふつうと違う数にしていることを、ピルの塗りで示す。 */
  marked?: boolean;
}>();
const count = defineModel<number>({ required: true });
const open = defineModel<boolean>("open", { required: true });
const id = useId();

function closeOnLeave(event: FocusEvent) {
  const wrapper = event.currentTarget as HTMLElement;
  if (!wrapper.contains(event.relatedTarget as Node | null)) {
    open.value = false;
  }
}

const roundButton =
  "inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control border-current text-item focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:cursor-not-allowed disabled:opacity-40";
</script>

<template>
  <div class="relative" @focusout="closeOnLeave" @keydown.esc="open = false">
    <button
      type="button"
      :aria-expanded="open"
      :aria-controls="id"
      :aria-label="`${count}${unit}。押すと数を変えられます`"
      :class="marked ? 'bg-ink text-ink-inverse' : 'bg-cream text-ink'"
      class="inline-flex h-touch min-w-14 items-center justify-center rounded-pill px-3 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="open = !open"
    >
      <slot />
    </button>
    <div
      v-show="open"
      :id="id"
      role="group"
      :aria-label="groupLabel"
      class="absolute right-0 bottom-full z-20 mb-2 flex w-60 flex-col gap-3 rounded-card bg-ink p-4 text-ink-inverse lg:top-full lg:bottom-auto lg:mt-2 lg:mb-0"
    >
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          :aria-label="`${step}減らす`"
          :disabled="count <= min"
          :class="roundButton"
          @click="count = Math.max(min, count - 1)"
        >
          −
        </button>
        <span aria-live="polite" class="text-title">
          <span class="text-numeral">{{ count }}</span> {{ unit }}
        </span>
        <button
          type="button"
          :aria-label="`${step}増やす`"
          :disabled="count >= max"
          :class="roundButton"
          @click="count = Math.min(max, count + 1)"
        >
          ＋
        </button>
      </div>
      <slot name="hint" />
    </div>
  </div>
</template>
