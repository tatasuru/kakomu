<script setup lang="ts">
import { computed } from "vue";
import { QUANTITY_MAX, quantityStep, stepQuantity } from "../../shared/units";
import type { Unit } from "../../shared/units";
import { formatQuantity } from "./model";

// 数量の −/＋(F-4.5・F-4.6)。増減の幅は単位で決まる。0 にする操作は削除なので、
// 1回分より減らせないときは「−」を押せなくする(削除は「…」から)。
const props = defineProps<{ name: string; quantity: number; unit: Unit }>();
const emit = defineEmits<{ change: [quantity: number] }>();

const stepLabel = computed(() => {
  const step = quantityStep(props.unit);
  return step === 1 ? "1つ" : formatQuantity(step, props.unit);
});
const less = computed(() => stepQuantity(props.quantity, props.unit, -1));
const more = computed(() =>
  props.quantity < QUANTITY_MAX ? stepQuantity(props.quantity, props.unit, 1) : null,
);

const buttonClass =
  "inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control border-ink text-item text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-disabled disabled:text-ink-muted";
</script>

<template>
  <div role="group" :aria-label="`${name}の数量`" class="flex shrink-0 items-center gap-1">
    <button
      type="button"
      :aria-label="`${stepLabel}減らす`"
      :disabled="less === null"
      :class="buttonClass"
      @click="less !== null && emit('change', less)"
    >
      −
    </button>
    <span aria-live="polite" class="min-w-14 text-center text-body whitespace-nowrap">
      {{ formatQuantity(quantity, unit) }}
    </span>
    <button
      type="button"
      :aria-label="`${stepLabel}増やす`"
      :disabled="more === null"
      :class="buttonClass"
      @click="more !== null && emit('change', more)"
    >
      ＋
    </button>
  </div>
</template>
